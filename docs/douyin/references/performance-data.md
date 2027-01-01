# 性能数据

`preview --json` 的 `report.runtime_performance` 来自 Web 模拟器；`perf collect --input <日志> --json` 可提取日志中的同类事件。已有 Android 设备时，先核实作品运行进程和 PID，再执行：

```sh
douyin-interact-bridge-cli perf surfaces --device <序列号> --json
douyin-interact-bridge-cli perf devfreq --device <序列号> --json
douyin-interact-bridge-cli perf collect --device <序列号> --pid <PID> --duration 30 --memory --memory-interval 5 --cpu-series --gpu --surface '<已核实层名>' --surface-interval 0.5 --devfreq '<已核实设备名>' --metrics-interval 1 --device-health --health-interval 10 --json
```

采样选项按设备能力和需要选用，并非必须同时开启。CLI 不清空 logcat。首条记录若是性能事件会保留并标记 `first_event_may_be_buffered`：它可能来自采集前的缓冲，对应事件对比不计算差值。进程重启后须重新核实 PID；设备、进程、Surface 与作品身份均未自动校验。只读已有日志时不要同时传设备采集选项。

Web 预览的 `--json` 默认收到首份可判定报告后退出，可能早于首个 rAF 采样窗口。CLI 支持时，可传 `--observe-duration <1–60>` 在首份成功报告后继续观察指定秒数；最终结果的 `observation` 包含请求时长、实际时长和完成状态。时长使用采集端单调时钟，`completed` 只表示观察计时结束，不证明浏览器全程运行或采样完整。此选项需要 `--json`，不能与 `--selftest-browser` 同用；按 CLI 输出的会话地址打开 Web 模拟器。未启用、主动停帧或回调不足时仍可能没有帧样本。

| 数据 | 口径和限制 |
|---|---|
| `runtime_boot`、`runtime_start_returned`、`first_draw_call` | 运行时启动、启动函数返回、H5 候选屏幕绘制调用后的时点，以 `runtime_boot` 为起点的墙上时钟毫秒。启动函数返回不表示加载完成；原生路径可能仅完成 SDK 初始化。绘制调用不代表屏幕真实呈现。时钟回拨时 `elapsed_ms` 为 `null`。 |
| `ready_callback` | 从运行时启动到业务调用 Ready，墙上时钟毫秒；不代表真实出画或宿主收到通知。时钟回拨时 `elapsed_ms` 为 `null`。 |
| `raf_interval_window` | H5 代码在启动前设置 `window.__dyPerfEnabled = true` 后，按约两秒输出回调时间戳间隔的最小值、均值、P95 和最大值；窗口内同一时间戳去重，最多保留 512 个间隔，超出的计入 `omitted_samples`。回调时间戳缺失或与原生运行时钟相差过大时，业务回调仍使用 `now()`；采样遇到此类回退、负值或时间戳回退时不计算该时段帧间隔，并记录 `raf_timestamp_unavailable`。存在该标记时保留此前样本但不计算帧指标差值。间隔可能包含主动停帧或切后台，不是屏幕呈现帧率。不足一窗不会输出。该采样会增加少量开销，设为 `false` 后停止。原生引擎尚未接入。 |
| `input_dispatch` | H5 在启动前设置 `window.__dyPerfInputEnabled = true` 后记录 `touchstart/end/cancel` 派发时点、序号、本地触点 ID 和同步派发耗时，不记录坐标或 move；最多 1000 条，超限标记截断。`dispatch_start_ms` 使用标注的 `performance_now` 或 `wall_elapsed`，`at_unix_ms` 是派发时的运行端墙上时间。异步处理、原生触摸到适配器和视觉反馈不在耗时内，不是端到端时延；采样和日志有开销。 |
| `memory.samples` | `--memory` 通过 Android `dumpsys meminfo` 采样指定进程 PSS，`pss_kib`、可解析时的 `rss_kib` 和 `breakdown` 中 Java Heap、Native Heap、Graphics、Code、Stack、Private Other、System 的 PSS 均为 KiB，不是单个作品独占内存。`sample_max_pss_kib` 仅是采样最大值，不是真实峰值；缺失分类不填零。`at_unix_ms` 是采集端请求开始时间，`duration_ms` 是请求耗时；`memory.errors` 和 `last_error` 记录失败。 |
| `process`、`cpu` | Android 启动 logcat 后和采集结束后分别读取 `/proc/<PID>/stat` 与 `/proc/stat`，保留进程名、`start_ticks`、用户态/内核态累计 ticks、系统汇总 ticks 及采集端时间。`cpu.percent` 是进程 ticks 增量占系统所有 CPU 汇总 ticks 增量的百分比，按所有 CPU 总量归一化，不是单核百分比或作品独占 CPU；两类快照顺序读取，结果是近似值。`same_instance` 仅表示两次启动 ticks 相同，不能证明全程未变化，也不核验作品身份；读取失败或计数回退标记不可用。不同设备或重启后的 ticks 不能直接比较。 |
| `cpu_series.samples` | `--cpu-series` 按 `--metrics-interval` 采样相邻进程和系统快照，记录各自采集端墙上时间、ticks 差和占所有 CPU 总时间的近似百分比。进程和系统顺序读取，重启或读取失败会记录错误；不是单核或作品独占 CPU。 |
| `gpu.samples` | `--gpu` 读取 Qualcomm KGSL 的 `gpubusy`，`busy`/`total` 是驱动最近窗口原始计数，`percent` 为其比例；作用范围为设备 GPU，不是作品独占数据。驱动窗口的起止时间未知，多次采样可能重复同一窗口；计数为 `0 0`、不支持或无权限时不可当作零。读取可能更新驱动在 GPU 关闭时的统计状态。 |
| `devfreq.samples` | `perf devfreq` 列出设备的 devfreq 名称，`--devfreq` 读取选定设备 `cur_freq`，输出 Hz 和采集端时刻。列表并非全为 GPU，需自行核实设备身份；驱动可能返回目标频率而非硬件实时频率，频率不等于 GPU 忙碌占比。 |
| `surface.samples` | `--surface` 对用户确认的精确层名读取 `SurfaceFlinger --latency` 的实际呈现时间；`fps` 是有重叠记录的采样间新帧数除以呈现时间跨度。Surface 默认每 0.5 秒采样，可用 `--surface-interval` 指定 0.1–60 秒；显式指定 `--metrics-interval` 时也会用于 Surface，除非同时指定 `--surface-interval`。缩短间隔有额外开销，设备调用耗时过长仍可能出现 `gaps`，不保证高刷设备一定可采集。`intervals_ns` 最多保留 512 个间隔，超出计入 `omitted_intervals`，仅完整窗口用 nearest-rank 给出 P50/P95/P99。结果仅代表该层缓冲更新，不是整屏刷新率；静止、后台停帧和动态刷新也可造成长间隔，不能直接认定掉帧。`first_observed_present_ns` 是基线快照后连续观测到的新呈现时间，不是互动内容或屏幕首帧。设备端时间是单调纳秒，`at_unix_ms` 是采集端请求开始时间，不能直接跨时钟相减；帧环覆盖、同名层、重建、权限问题及无新帧分别记录或标为不可用。不会清空 SurfaceFlinger 帧记录。 |
| `device_health.samples` | `--device-health` 按 `--health-interval` 读取设备级 `dumpsys battery`、`dumpsys thermalservice` 和电池 sysfs 电流、电压。电池电压为 mV、温度为 0.1°C、电荷计数为 µAh；热传感器为 °C，sysfs 电流为 µA、电压为 µV。各来源有独立采集端时间、耗时和错误；电流符号及实际厂商行为需核实，电流和电压非同时读取，不推算功耗。`updates_stopped`、`status_overridden` 提示系统状态可能被覆盖；传感器最多 128 个并记录省略数。均为全设备数据，不能归因作品独占功耗。 |
| `incidents` | 仅识别目标 PID 的 AndroidRuntime `FATAL EXCEPTION` 日志线索，保留类型、PID 和设备墙上时间，不保留原文；最多 100 条并记录省略数，首条可能来自缓冲会标记。没有记录不代表没有崩溃，系统进程中的 ANR 和原生崩溃未覆盖。 |

`status: no_observations` 表示没有取得受支持的事件、异常线索或有效 CPU/PSS/GPU/Surface/devfreq/设备状态样本，即使可能有进程快照，也不是性能通过。采集中断或 logcat 提前退出时返回错误和已获取的 `report`；`duration_s` 是请求时长，`actual_duration_ms` 是 logcat 实际采集时长，结束后的进程探测可能额外耗时。检查 `unavailable`：宿主加载、包下载和解压、宿主出卡、首次屏幕实际出画、整屏呈现帧率、触摸到视觉反馈、ANR、原生崩溃、非 KGSL GPU 忙碌占比及作品独占功耗仍未接入；所选 Surface 的帧更新不能代替这些事件。样本时间使用各自标注的时钟，不要直接跨设备或跨来源相减。前后对比须保留设备、进程、作品版本、场景和采集条件；模拟器结果不能当真机结果。

运行时日志和 ADB 轮询本身有开销；记录采样间隔、请求耗时和可能的漏采。数据可用性取决于设备、厂商和权限，缺失或失败不能当作零。默认间隔是采集参数，不是性能验收阈值。

## 记录条件与对比

可向 `perf collect` 传 `--context <条件.json>`，文件例如：

```json
{
  "environment": "android",
  "device": "设备序列号",
  "app_id": "作品标识",
  "build_id": "版本或产物指纹",
  "scene": "feed",
  "workload": "本次操作与负载描述",
  "cache_state": "warm",
  "network": "实际网络条件",
  "os_version": "系统版本",
  "host_version": "宿主版本",
  "process_name": "实际运行进程名",
  "duration_s": 30
}
```

只填写已知事实，不要写入令牌、账号隐私或其他敏感信息；`cache_state` 可为 `cold`、`warm` 或 `unknown`，其余未知字段省略。Android 设备采集会带入命令行的设备、环境及请求时长，若文件中的值与命令不一致则报错。日志文件需自行确认只包含同一次作品与运行条件；这些条件均由调用方声明，CLI 不自动核验。

```sh
douyin-interact-bridge-cli perf compare <优化前.json> <优化后.json> --json
```

没有运行条件的预览报告可分别传 `--before-context <前条件.json>`、`--after-context <后条件.json>`，不能覆盖报告已有条件。模拟器性能日志使用独立限额，`events_truncated` 表示转发截断；截断或首条事件可能来自缓冲时不计算对应事件差值。

输出 `comparison.state`、`reasons` 和各指标的 `before`、`after`、`delta`。只有两侧采集成功、采集来源与环境、设备、作品、场景、负载、缓存、网络、系统、宿主和时长均有声明且一致、两侧构建 ID 均已记录时，状态为 `declared_match`，可计算差值；这不是自动核验通过。构建 ID 允许不同。缺失或冲突时状态为 `insufficient_context` 或 `incompatible`，保留观测值但不计算差值。

每个摘要的 `value` 是该侧样本中位数，`count`、`min`、`max` 展示样本量和范围。`process_cpu_window_percent` 汇总 CPU 时序窗口；`surface_window_p95_ms` 和 `surface_window_p99_ms` 汇总各呈现窗口的分位数，其窗口分位数的中位数不是整次运行的分位数。事件或帧样本被截断时不计算对应差值；CPU/PSS 还要求进程名和时长一致，CPU 时序/PSS/GPU/Surface 要求采样间隔一致且无错误，Surface 要求层名一致、记录连续且没有无新帧区间。Android 日志采集的进程实例发生变化或快照不可用时，保留观测值和原因，不计算差值；旧报告缺少进程信息也视为不可用。样本少时不能据此认定性能改善或退化。

模拟器 rAF 窗口的差值还要求两侧报告均含完整的 `observation`，且 `requested_s` 一致；默认立即结束的旧报告或未指定 `--observe-duration` 的报告保留样本但不计算帧差值。`before_observation`、`after_observation` 保留请求时长与实际计时，计时完成仍不证明浏览器全程运行。

包体大小可独立比较，不需要真机运行条件：

```sh
douyin-interact-bridge-cli perf compare-package <优化前-pack.json> <优化后-pack.json> --json
```

该命令读取两份成功的 `check --json` 或 `pack --json` 结果，按分包 `root` 对齐 ZIP、主包与分包字节数；新增或删除分包的缺失侧和差值为 `null`。构建、压缩配置和产物身份需自行核对；包体变化不能直接推断真机启动、帧率或内存改善。
