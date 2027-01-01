# SDK 调用时序

接入方式和能力清单见 [sdk.md](sdk.md)。以下流程由业务代码处理，公共 SDK 不自动等待、重试或销毁。可复制 [media-timing.mjs](../assets/timing/media-timing.mjs) 和 [async-timing.mjs](../assets/timing/async-timing.mjs) 到工程，按需导入其中的函数；它们未注入底层 SDK。

## 音频起播与 seek

依赖就绪事件时，InnerAudio 先登记 `onCanplay/onError`，GameAudio 先登记 `oncanplay/onerror`，再赋 `src`。用 `prepareAudio` 创建播放入口，在有效点按中调用 `playFromGesture()`；尚未 ready 时保留入口供下次点按，不把迟到的 ready 当成新手势。单纯 `src` 后直接 `play()` 仍是合法原生调用。

GameAudio 起播前先经 `createMediaElementSource` 接入最终连到 `destination` 的节点网络，自动播放也一样。原始 ArrayBuffer 需先经 `decodeAudioData` 解码，得到的 AudioBuffer 可以复用。每次播放创建新 Source，依次赋 `buffer`、连接输出、`start()`，每个 Source 只起播一次。复用 `playDecodedBuffer`。

InnerAudio seek 前先比较 `currentTime`，同位置不保证有事件；未到位时先登记 `onSeeked` 和错误监听，再 `seek(seconds)`，确认到位后继续。复用 `seekAudio`，传入场景 AbortSignal，切页取消等待并清理监听。

## 视频首帧与目标帧

创建上屏视频前先实际领取主画布；可信 H5 bootstrap 已领取时复用已有画布。离屏视频的 `onCanplay` 表示可以开始播放，在该回调或设 `src` 后主动 `play()` 启动解码；不要等到 `onCandraw` 才首次播放。

每次写 `src` 都是新一代资源，重置可绘制标记并等待本代 `onCandraw`。收到首帧后，用 `paintTo` 绘入**已成功取得 `getContext('2d')` 的独立离屏画布**，再用主屏 `ctx.drawImage` 合成。切换视频时释放旧播放器；成功 `destroy()` 后不再 play、seek、paintTo 或写 src，清理允许重复 destroy、off、pause/stop。

`Video.seek()` 后暂停 paintTo 和以 Video 为源的 texImage2D，等待当前 src、本次目标帧实际解码。跳转到当前位置也可能重新解码。`stop()` 会取消旧跳转，再次绘制要等第 0 帧就绪。`onCandraw` 只证明每个 src 的首帧，seek 返回、普通 timeupdate 和 currentTime 到位都不算目标帧完成。

`seekVideoFrame` 要显式接入真实解码完成能力；当前公共 Video 合同未提供通用目标帧完成 API，缺少提供方时拒绝等待。等待器在 seek 前注册，返回 Promise，每次使用独立 AbortSignal；失败、完成或外部取消均须释放监听，不能以模拟状态代替真实解码。

Canvas 2D 转换按[预制影片选路](canvas2d/canvas2d-recipes.md#预制影片选路)验证包内媒体和实际绘制，iOS／Android 端内播放表现另行验收。

## 异步成功结果与场景取消

| 操作 | 何时消费结果 |
| --- | --- |
| `chooseVideo` | `success.tempFilePath` 才能作为合成输入 |
| `mergeVideo`、`addAudioTrack` | `success.videoPath` 才能播放或继续处理 |
| 画布异步导出 | 只消费 `success.tempFilePath` |
| `createInteractiveButton` | `success` 返回实例后才 `onTap/show` |

任务对象、100% 进度和 `complete` 都不是成功。复用 `callbackResult`，调用方捕获失败和取消；传入场景 AbortSignal，退出时取消后续消费。示例封装返回 Promise，原生 dy 仍是回调接口。

按钮复用 `createSceneButton`：场景退出时 abort，清理监听并销毁；切页后迟到的实例只 destroy，不再绑定或显示。

## 模拟器与 check 的覆盖边界

两者共用同一套能力和时序策略，十条确定性规则见 [checklist.md 的 API 时序](checklist.md#api-时序)。共用业务脚本验证这些规则及连续 seek、自动起播和音频重连。运行确认违规后会在 ZIP 写入前阻断，业务 catch、后续 ready 和报告截断不能消除失败。

| 覆盖项 | 模拟器 | check |
| --- | --- | --- |
| 主画布、媒体销毁、视频首帧/目标帧、Buffer/输出连接 | 共用规则，使用浏览器帧事实 | 共用规则，使用 Node 模拟事实 |
| ready/手势、音频 seek 等待、异步 success、场景取消 | 高层示例与流程测试，不全局推断违规 | 同一高层示例与流程测试，不全局推断违规 |
| choose/merge/addAudioTrack、按钮、画布导出完整生命周期 | 合成和按钮有适配；chooseVideo 忽略，画布导出未实现 | Node 尚无这些接口的完整生命周期适配 |

时序通过只证明本次观察操作；未执行分支、异步能力完整生命周期、真实媒体解码、浏览器授权及 iOS／Android 效果仍需另验。测试替身和 Node 模拟事实不能作为真机验收结论。
