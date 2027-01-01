# RallyLoop Game Feedback

《乒坛地下皇》玩家在小红书、抖音评论区和 TapTap 提的建议，归类计数，做成可以点开看原话的饼状图。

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
| `handled.json` | 哪些反馈已经开 Project 处理，手动维护，更新脚本不碰它 |
| `index.html` `style.css` `app.js` | 网页，没有依赖，也不用编译 |

## 标记已处理

给一类反馈开了 Project 以后，在 `handled.json` 里加一条。网页上勾“去掉已处理”，饼图就只统计剩下的。一条记录都没有时，网页不显示这个选项。

```json
{
 "handled": [
  { "category": "类别 id", "issue": "对应的 issue 或 Project 链接" },
  { "category": "类别 id", "quotes": ["只处理了这一句原话"] }
 ]
}
```

- `category` 是 `data.json` 里的类别 `id`。
- 不写 `quotes` 就是整类都算已处理，以后新出现的同类反馈也算。只处理了其中几句就写 `quotes`，文字要和 `data.json` 里的一样。
- `issue` 只是给自己留的记录，网页不显示。这个仓库是公开的，不想公开的链接不要写。

## 更新

每 2 小时读一次小红书、抖音的评论和 TapTap 的评价、论坛，有变化就更新 `data.json`。本地预览：在这个文件夹里运行 `python3 -m http.server`。
