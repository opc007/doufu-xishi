#!/usr/bin/env python3
"""Explicit, frame-bounded subtitle repair. Never edits the source."""
import argparse, hashlib, json, math, subprocess, tempfile
FFMPEG = "ffmpeg"
from pathlib import Path
from fractions import Fraction

def run(cmd, **kw):
    return subprocess.run(cmd, check=True, **kw)
def probe(p):
    return json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(p)]))['streams']
def sha(p):
    h=hashlib.sha256()
    with open(p,'rb') as f:
        for b in iter(lambda:f.read(1024*1024),b''): h.update(b)
    return h.hexdigest()
def audiohash(p):
    return subprocess.check_output([FFMPEG,'-v','error','-i',str(p),'-map','0:a:0','-f','hash','-hash','sha256','-']).decode().strip()
def ass_font(style):
    font = style.get('font_name', 'PingFang SC')
    if not isinstance(font, str) or not font.strip() or any(c in font for c in ',\\\r\n{}'):
        raise ValueError('font_name must be a nonempty ASS-safe font family')
    return font.strip()

def validate(d,v):
    ass_font(d.get('style', {}))
    w,h=v['width'],v['height'];fps=float(Fraction(v['avg_frame_rate']));duration=float(v['duration'])
    if abs(fps-float(Fraction(v['r_frame_rate'])))>0.001:raise ValueError('VFR input: normalize explicitly and preserve source-time map first')
    if d.get('source_sha256')!=sha(d['source']):raise ValueError('source hash mismatch')
    if d.get('frame_size')!=[w,h]:raise ValueError('mask coordinates do not match source resolution')
    if not d.get('text_evidence'):raise ValueError('text_evidence required; ASR alone is not authoritative')
    for r in d.get('repairs',[]):
        if not 0<=r['start']<r['end']<=duration+1/fps:raise ValueError('invalid repair interval')
        x,y,rw,rh=r['roi'];mx,my,mw,mh=r['mask']
        if not (0<=x<x+rw<=w and 0<=y<y+rh<=h and x<=mx<mx+mw<=x+rw and y<=my<my+mh<=y+rh):raise ValueError('invalid ROI/mask')
    frame_count = (int(v['nb_frames']) if str(v.get('nb_frames', '')).isdigit()
                   else math.ceil(duration * fps - 1e-8))
    rendered_caption_frames=[]
    prev=0
    for c in d.get('captions',[]):
        if not (prev<=c['start']<c['end']<=duration+1/fps):raise ValueError('overlapping/invalid captions')
        if any(x in c['text'] for x in ['{','}','\\']):raise ValueError('ASS control syntax not allowed in caption text')
        ass_start, ass_end = round(c['start'] * 100) / 100, round(c['end'] * 100) / 100
        first = max(0, math.floor(ass_start * fps) - 1)
        stop = min(frame_count, math.ceil(ass_end * fps) + 1)
        frames=[frame for frame in range(first,stop) if ass_start <= frame/fps < ass_end]
        if not frames:raise ValueError('ASS caption appears on no video frame; extend or merge the cue')
        rendered_caption_frames.append(frames)
        prev=c['end']
    if d.get('captions') and not d.get('source_is_clean'):
        # Removing a different frame interval does not make this caption safe.
        # Spatial masks still require the visual review specified by the skill.
        spans=sorted((r['start'],r['end']) for r in d.get('repairs',[]))
        for c in d['captions']:
            covered=c['start']
            for lo,hi in spans:
                if hi<=covered:continue
                if lo>covered+1e-9:break
                covered=max(covered,hi)
                if covered>=c['end']-1e-9:break
            if covered<c['end']-1e-9:raise ValueError('Caption interval is not covered by removal; unknown hard subtitles cannot be overlaid')
        # ASS events use centiseconds; removal uses decoded frame timestamps.
        # Equal JSON endpoints can therefore still expose an unclean tail frame.
        for frames in rendered_caption_frames:
            for frame in frames:
                t = frame / fps
                if not any(lo <= t < hi for lo, hi in spans):
                    raise ValueError(f'ASS caption displays on unremoved frame {frame} at {t:.9f}s; align removal with rendered frames')
    return w,h,fps

def ass_time(t):
    n=round(t*100);return f'{n//360000}:{n//6000%60:02}:{n//100%60:02}.{n%100:02}'
def main():
    ap=argparse.ArgumentParser();ap.add_argument('plan',type=Path);ap.add_argument('--out',required=True,type=Path);ap.add_argument('--model',type=Path);ap.add_argument('--check-only',action='store_true');ap.add_argument('--ffmpeg',default='ffmpeg');a=ap.parse_args()
    global FFMPEG
    FFMPEG=a.ffmpeg
    a.out=a.out.resolve()
    d=json.loads(a.plan.read_text());src=Path(d['source']).resolve();d['source']=str(src)
    if a.out.resolve()==src:raise ValueError('output must differ from source')
    v=next(s for s in probe(src) if s['codec_type']=='video');w,h,fps=validate(d,v)
    if d.get('captions'):
        filters=subprocess.check_output([FFMPEG,'-hide_banner','-filters'],stderr=subprocess.DEVNULL).decode()
        if not any(' ass ' in line for line in filters.splitlines()):raise ValueError('Selected ffmpeg lacks libass; pass --ffmpeg with compatible binary before processing')
    if a.check_only:print('Plan valid; no media written');return
    if a.out.exists():raise ValueError('output already exists; choose a new version')
    import cv2,numpy as np,torch
    torch.set_num_threads(2)
    if d.get('repairs') and not a.model:raise ValueError('--model required for removal')
    model=torch.jit.load(str(a.model),map_location='cpu').eval() if a.model else None
    a.out.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='subtitle-repair-',dir=a.out.parent) as tmp:
        tmp=Path(tmp);silent=tmp/'silent.mp4';cap=cv2.VideoCapture(str(src));enc=subprocess.Popen([FFMPEG,'-v','error','-f','rawvideo','-pix_fmt','bgr24','-s',f'{w}x{h}','-r',v['avg_frame_rate'],'-i','-','-an','-c:v','libx264','-threads','2','-crf','18','-pix_fmt','yuv420p',str(silent)],stdin=subprocess.PIPE)
        count=changed=0
        try:
            while True:
                ok,im=cap.read()
                if not ok:break
                t=count/fps
                for r in d.get('repairs',[]):
                    if not r['start']<=t<r['end']:continue
                    x,y,rw,rh=r['roi'];mx,my,mw,mh=r['mask'];sw=512;sh=max(8,round(rh/rw*sw/8)*8)
                    small=cv2.resize(im[y:y+rh,x:x+rw],(sw,sh));mask=np.zeros((rh,rw),np.float32);mask[my-y:my-y+mh,mx-x:mx-x+mw]=1
                    mm=cv2.resize(mask,(sw,sh),interpolation=cv2.INTER_NEAREST)
                    rgb=cv2.cvtColor(small,cv2.COLOR_BGR2RGB);it=torch.from_numpy(rgb.transpose(2,0,1).copy()).float()[None]/255;mt=torch.from_numpy(mm)[None,None]
                    with torch.inference_mode():pred=model(it,mt)[0].permute(1,2,0).numpy()
                    patch=cv2.resize(cv2.cvtColor((np.clip(pred,0,1)*255).astype(np.uint8),cv2.COLOR_RGB2BGR),(rw,rh));alpha=cv2.GaussianBlur(mask,(5,5),0)[:,:,None]
                    im[y:y+rh,x:x+rw]=(im[y:y+rh,x:x+rw]*(1-alpha)+patch*alpha).astype(np.uint8);changed+=1
                enc.stdin.write(im.tobytes());count+=1
            enc.stdin.close()
            if enc.wait()!=0:raise RuntimeError('encoder failed')
        finally:cap.release()
        if abs(count-int(v.get('nb_frames',count)))>0:raise ValueError('frame count changed')
        args=[FFMPEG,'-v','error','-i',str(silent),'-i',str(src),'-map','0:v:0','-map','1:a:0?']
        if d.get('captions'):
            style=d.get('style',{});fontsize=style.get('font_size',38);margin=style.get('margin_v',300)
            ass=tmp/'captions.ass';s=f'[Script Info]\nScriptType: v4.00+\nPlayResX: {w}\nPlayResY: {h}\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Default,{ass_font(style)},{fontsize},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,2,0,2,20,20,{margin},1\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n'
            for c in d['captions']:s+=f"Dialogue: 0,{ass_time(c['start'])},{ass_time(c['end'])},Default,,0,0,0,,{c['text']}\n"
            ass.write_text(s);args+=['-vf','ass=captions.ass','-c:v','libx264','-threads','2','-crf','18','-pix_fmt','yuv420p']
        else:args+=['-c:v','copy']
        args+=['-c:a','copy','-movflags','+faststart',str(a.out)];run(args,cwd=tmp)
    run([FFMPEG,'-v','error','-i',str(a.out),'-f','null','-'])
    av=[s for s in probe(src) if s['codec_type']=='audio'];audio_equal=audiohash(src)==audiohash(a.out) if av else None
    outv=next(s for s in probe(a.out) if s['codec_type']=='video')
    report={'source':str(src),'source_sha256':sha(src),'output_sha256':sha(a.out),'plan_sha256':sha(a.plan),'model_sha256':sha(a.model) if a.model else None,'frames':count,'processed_frame_regions':changed,'output_frames':int(outv['nb_frames']),'audio_pcm_identical':audio_equal,'source_duration':v['duration'],'output_duration':outv['duration'],'visual_review':'NOT_PERFORMED_BY_SCRIPT','temporal_and_perceptual_review':'REQUIRED'}
    a.out.with_suffix('.report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps(report,ensure_ascii=False))
if __name__=='__main__':main()
