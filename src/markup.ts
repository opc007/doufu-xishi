export const MARKUP = `
  <div class="shell">
    <div class="stage" id="stage" data-screen="load">
      <canvas id="game"></canvas>

      <div class="hud hidden" id="hud">
        <div class="hud-top">
          <div class="card left" id="percent-card">
            <small>豆腐</small><strong id="percent">100%</strong>
          </div>
          <div class="score">
            <strong id="score">0</strong>
            <span class="mult" id="mult">×1</span>
          </div>
          <button class="round" id="pause-btn" type="button" aria-label="暂停"><i class="ico-pause"></i></button>
        </div>
        <div class="track" id="track">
          <span class="track-fill" id="bar"></span>
          <i style="left:33.3%"></i><i style="left:66.6%"></i>
          <b class="track-tofu" id="track-tofu"></b>
          <em>脸</em>
        </div>
        <div class="fire" id="fire" aria-label="火势"></div>
        <div class="bubble" id="speech"></div>
        <div class="lesson" id="lesson"><p id="lesson-text"></p><button id="lesson-skip" type="button">跳过教学</button></div>
        <div class="banner" id="banner"></div>
        <div class="mash" id="mash"><strong>连点！</strong><span id="mash-count"></span></div>
        <button class="act counter" id="counter" type="button"><span>糊脸</span></button>
        <button class="act jump" id="jump" type="button"><span>跳</span></button>
      </div>

      <section class="screen load show" id="load">
        <h1 class="logo">豆腐西施</h1>
        <div class="load-bar"><span id="load-bar"></span></div>
        <p id="load-text">正在磨豆子</p>
        <button class="ghost hidden" id="load-retry" type="button">再试一次</button>
      </section>

      <section class="screen title" id="title">
        <div class="brand">
          <h1 class="logo">豆腐西施</h1>
          <p>接黄豆，躲菜刀，攒满豆香糊她一脸</p>
        </div>
        <div class="actions">
          <button class="big primary" id="start-easy" type="button"><b>简单</b><small>一把刀</small><em id="best-easy"></em></button>
          <button class="big dark" id="start-hard" type="button"><b>难</b><small>两把刀</small><em id="best-hard"></em></button>
          <div class="row">
            <button class="ghost" id="open-book" type="button">菜谱 <span id="book-count"></span></button>
            <button class="ghost" id="open-settings" type="button">设置</button>
          </div>
        </div>
      </section>

      <section class="screen sheet" id="book">
        <div class="panel">
          <header><h2>菜谱</h2><button class="round small" data-close type="button" aria-label="关闭">×</button></header>
          <div class="scroll">
            <div class="dishes" id="dishes"></div>
            <h3>成就 <span id="achieve-count"></span></h3>
            <ul class="achieves" id="achieves"></ul>
          </div>
        </div>
      </section>

      <section class="screen sheet" id="settings">
        <div class="panel short">
          <header><h2>设置</h2><button class="round small" data-close type="button" aria-label="关闭">×</button></header>
          <div class="field"><span>滑动速度</span><div class="seg" data-sens-box>
            <button type="button" data-sens="slow">慢</button><button type="button" data-sens="normal">标准</button><button type="button" data-sens="fast">快</button>
          </div></div>
          <div class="field"><span>声音</span><div class="seg"><button type="button" data-mute></button></div></div>
          <div class="field"><span>教学</span><div class="seg"><button type="button" id="replay-lesson">再学一遍</button></div></div>
          <dl class="keys">
            <div><dt>移动</dt><dd class="touch">左右拖</dd><dd class="keyboard">← →</dd></div>
            <div><dt>跳</dt><dd class="touch">上滑</dd><dd class="keyboard">空格</dd></div>
            <div><dt>糊脸</dt><dd class="touch">下滑</dd><dd class="keyboard">↓</dd></div>
            <div><dt>挑衅</dt><dd class="touch">点西施</dd><dd class="keyboard">T</dd></div>
          </dl>
        </div>
      </section>

      <section class="screen sheet" id="pause">
        <div class="panel short">
          <header><h2>先停一下</h2></header>
          <div class="field"><span>滑动速度</span><div class="seg" data-sens-box>
            <button type="button" data-sens="slow">慢</button><button type="button" data-sens="normal">标准</button><button type="button" data-sens="fast">快</button>
          </div></div>
          <div class="field"><span>声音</span><div class="seg"><button type="button" data-mute></button></div></div>
          <dl class="keys">
            <div><dt>移动</dt><dd class="touch">左右拖</dd><dd class="keyboard">← →</dd></div>
            <div><dt>跳</dt><dd class="touch">上滑</dd><dd class="keyboard">空格</dd></div>
            <div><dt>糊脸</dt><dd class="touch">下滑</dd><dd class="keyboard">↓</dd></div>
            <div><dt>挑衅</dt><dd class="touch">点西施</dd><dd class="keyboard">T</dd></div>
          </dl>
          <button class="big primary single" id="resume" type="button"><b>继续</b></button>
          <div class="row">
            <button class="ghost" id="restart" type="button">重来</button>
            <button class="ghost" id="quit" type="button">回标题</button>
          </div>
        </div>
      </section>

      <section class="screen result" id="result">
        <h2 id="grade"></h2>
        <div class="plate" id="plate"><img id="dish" alt="" /></div>
        <div class="stars" id="stars"><i></i><i></i><i></i></div>
        <div class="final"><strong id="final-score">0</strong><span id="record">新纪录</span></div>
        <div class="facts" id="facts"></div>
        <p class="fresh" id="fresh"></p>
        <div class="actions">
          <button class="big primary single" id="retry" type="button"><b>再来一局</b></button>
          <div class="row">
            <button class="ghost" id="share" type="button">分享成绩</button>
            <button class="ghost" id="home" type="button">回标题</button>
          </div>
        </div>
      </section>

      <div class="toast" id="toast"></div>
      <div class="poster hidden" id="poster">
        <img id="poster-img" alt="成绩图" />
        <p id="poster-hint">可以截图保存这张成绩图</p>
        <button class="ghost" id="poster-close" type="button">关闭</button>
      </div>
    </div>
  </div>
`;
