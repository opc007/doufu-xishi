/* Generated raster previews are decoded as images, never as browser documents. */
(function(root){
 var sequence=0,session=Date.now(),maximumBytes=1024*1024;
 function parse(src){
  var m=String(src).match(/^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/i);if(!m)throw Error('Only generated PNG data images are supported');
  var data=m[1].replace(/\s/g,''),size=data.length/4*3-(data.endsWith('==')?2:data.endsWith('=')?1:0);
  if(data.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(data)||size>maximumBytes||size<33)throw Error('Invalid or oversized PNG data image');
  var head=[],bits=0,value=0,alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  for(var i=0;i<44&&head.length<33;i++){var v=alphabet.indexOf(data[i]);if(v<0)break;value=(value<<6)|v;bits+=6;if(bits>=8){bits-=8;head.push((value>>>bits)&255);}}
  if([137,80,78,71,13,10,26,10].some(function(v,i){return head[i]!==v;})||head[12]!==73||head[13]!==72||head[14]!==68||head[15]!==82)throw Error('Invalid PNG signature or IHDR');
  var u32=function(i){return ((head[i]*16777216)+(head[i+1]<<16)+(head[i+2]<<8)+head[i+3])>>>0;},width=u32(16),height=u32(20);
  if(!width||!height||width>2048||height>2048||width*height>4194304)throw Error('Generated PNG dimensions exceed Canvas2D bounds');
  return {data:data,bytes:size,width:width,height:height};
 }
 async function load(src){
  var png=parse(src),file=root.KwaiFile.userDataPath+'/yoola-raster-'+session+'-'+(++sequence)+'.png';
  if(!root.KwaiFile.userDataPath)throw Error('Native raster file system unavailable');
  root.KwaiFile.writeSync(file,png.data,'base64');
  try{var image=await root.KwaiMedia.Image.load(file);if(image.width!==png.width||image.height!==png.height)throw Error('Decoded raster dimensions changed');return image;}
  finally{try{root.KwaiFile.removeSync(file);}catch(e){console.warn('[Canvas2D] raster cleanup failed',e);}}
 }
 root.KwaiRasterImages={parse:parse,load:load};
})(typeof window!=='undefined'?window:globalThis);
