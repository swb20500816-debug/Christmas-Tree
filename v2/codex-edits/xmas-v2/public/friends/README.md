# 朋友专属页数据

把「更多 → 制作朋友专属页」导出的 `<slug>.json` 放到这个目录，然后重新构建并部署。
页面会用 `?to=<slug>` 读取 `friends/<slug>.json`。
不要再放其他无关文件；构建时本目录会原样复制到 `public/friends/`。
