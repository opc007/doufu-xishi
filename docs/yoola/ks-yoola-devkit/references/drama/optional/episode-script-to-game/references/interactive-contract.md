# 互动剧本与交接

`interactive-script.json`为本包中间格式，不等同于任何既有引擎schema。

```json
{
 "schema": "interactive-draft/1",
 "entry": "s1",
 "stateDefinitions": {"evidence": {"type":"integer","initial":0}},
 "nodes": [
  {"id":"s1","kind":"scene","sourceScenes":["S001"],"text":"冲突发生，玩家需决定是否核对封存袋。","next":"c1","media":[]},
  {"id":"c1","kind":"choice","options":[
   {"id":"verify","text":"核对编号","target":"s2","changes":{"evidence":1},"condition":null,"access":"free"},
   {"id":"leave","text":"先行离开","target":"s3","changes":{},"condition":null,"access":"free"}]},
  {"id":"s2","kind":"scene","sourceScenes":["S002"],"text":"现场核对编号，获得签收记录。","next":"e1","media":[]},
  {"id":"s3","kind":"scene","sourceScenes":["S003"],"text":"离开后错过当场核验。","next":"e2","media":[]},
  {"id":"e1","kind":"ending","text":"记录保全","media":[]},
  {"id":"e2","kind":"ending","text":"线索暂失","media":[]}
 ]
}
```

示例为虚构结构，media空表示待生产，不能直接发行。scene与ending都要拆实际视频单元和分镜；每镜含shot_id、video_id、branch_id、起止状态、时间预算、视觉提示、对白白名单、资产引用。运行时不支持的字段列适配缺口，不默默丢弃。

确定性验收：ID唯一、入口/目标存在、节点可达、非结局无死路、循环有明确退出；状态类型/初值/变化/条件一致、每结局真实可达。语义验收：真实选择、即时不同后果、适量汇流、原作动机和个性保留。图可达不等于带状态条件可达，分别验证。

交付`interactive-script.json`、`ending-paths.md`、`media-budget.csv`、`validation.md`。下游comic-aigc-product以video_id/shot_id生产并回填媒体；之后drama-video-to-game设计小游戏，已确认分支不得被无说明压回单线。
