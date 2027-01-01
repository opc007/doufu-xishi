# Yoroll 数据契约

项目包含id/title/idea/settings/story/elements/chapters/episodes/scenes/publishing。story为对象。已有工程以实际contracts.py为准；本说明不声称跨版本无损兼容。

story结构：gear（structure/units/ip/monetize/genre/forks/endings/lowPoint）、title/sub、overview/audience/selling、world（timespace/power/rules/fragments）、roles、conflict（outer/inner/theme/hook）、beats、units、states、antiShortcut、endings、av（stylePrefix/palette/imagery/camera/sound）、play、notes。

原生七件骨架校验包含9拍、units数量匹配、定性四档状态等要求；使用原CMS需先核目标版本的校验。对外新创作按用户规模，不把旧默认2–5结局、固定恋爱结局或固定句式当所有题材铁律；若原CMS校验不接受用户要求，报告兼容差异，使用本地交付或调整适配器，不静默改故事。

元素：`id/kind/name/description/prompt/image/history`，kind为character/scene/prop；角色按需age/personality。参考图属于具体元素，不混用角色身份。

分镜：`id/chapter/episode/title/description/characters/scene/props/duration/imagePrompt/videoPrompt/image/video/transition/next/options/qte/history`。chapter/episode/元素ID必须存在。transition按原工程可用值natural/choice/gameplay/ending；不要把qte子字段名直接当成已支持的transition枚举。

options含label/target/delta/unlock/unlockText；unlock能力按实际引擎核对。qte含type/count/duration/success/failure。必须有实际实现才可使用；设计字段存在不证明引擎支持。

媒体未制作时image/video空，不能填假URL。当前媒体写字段，旧值入项目history；每次结果回写记录输入版本/哈希，输入已变时作为候选保存，不能覆盖新稿。

Yoroll的story状态与导出引擎数值不是天然一一对应；多状态、条件和结局必须列显式映射及未支持项。
