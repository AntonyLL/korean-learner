<img src="assets/icon.svg" width="64" height="64" alt="">

# 韩语学习器

一个给中文母语者用的韩语学习网页，支持询问韩语表达、点评韩语、对话练习和点读韩文。

本机默认的 Node.js 16 版本过旧。每次打开新终端时先把 `/usr/bin` 放到 PATH 最前，使用 Node.js 20.19.2，再在项目目录运行以下命令。

```sh
export PATH=/usr/bin:$PATH
npm ci
npm run dev
```

`src/` 放页面和入口，`src/lib/` 放核心逻辑，单元测试和源码放在一起，`e2e/` 放浏览器测试。
