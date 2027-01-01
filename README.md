# RallyLoop Game Feedback

《乒坛地下皇》玩家在小红书和抖音评论区提的建议，归类计数，做成可以点开看原话的饼状图。

网页：https://rallyloop.github.io/RallyLoopGameFeedback/

## 怎么数

- 说的是同一件事就归到同一类。
- 同一个人重复提同一件事算 1 次，一条评论提到两件事各算 1 次。
- 纯夸赞、问在哪玩、闲聊和作者自己的回复不算。
- 只公开原话和平台，不公开昵称。

## 文件

| 文件 | 内容 |
|---|---|
| `data.json` | 分类后的反馈，由更新脚本生成，不要手改 |
| `index.html` `style.css` `app.js` | 网页，没有依赖，也不用编译 |

每 2 小时读一次评论，有变化就更新 `data.json`。本地预览：在这个文件夹里运行 `python3 -m http.server`。
