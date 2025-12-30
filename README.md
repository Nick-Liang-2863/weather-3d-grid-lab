# 3D Grid Weather Lab (Front-end Only)

一个面向学生的天气科普仿真与可视化 Web 项目：在浏览器中模拟并渲染三维网格（3D grid）里的温度、湿度、风、云、降水、日夜辐射等变量。强调 **可解释、可交互、可复现**，不追求业务级数值预报精度。

## 亮点
- **零安装依赖**：直接双击 `index.html` 或静态站点打开即可运行（Three.js 通过 CDN 引入）
- **纯前端**：无后端服务依赖，适合 GitHub Pages / Cloudflare Pages / Netlify 静态部署
- **可解释**：内置因果链条解释面板：`T → es(T) → RH → condensation → cloud → precip`
- **可交互**：点选网格点看时间序列；Shift+单击注入热量/水汽扰动
- **可复现**：3 个一键预设场景；支持复制分享链接（URL query 参数）

## 本地打开（无需安装）
1. 下载或 clone 仓库
2. 直接用浏览器打开 `index.html`

> 说明：该页面会 `fetch("./scenes.json")`。在少数严格环境中直接双击可能限制本地 fetch；若遇到这种情况，用任意静态文件服务器打开即可（例如 VSCode Live Server）。这不属于“安装依赖”，只是打开方式不同。

## GitHub Pages 部署
Settings → Pages → Deploy from a branch → 选择 `main` / `root`。

## 简化模型（教学向）
- 状态：T, q, cloud, precip, u,v,w
- 平流：Semi-Lagrangian（稳定）
- 扩散：Laplacian
- 湿过程：RH>RH0 触发凝结，cloud>C0 触发降水
- 辐射：日照加热 + 夜间冷却（近地层加权）
- 稳定性：clamp + NaN guard + CFL 提示（约 max(|V|)*dt）

## 预设场景（scenes.json）
- 冷锋过境
- 暖湿气流抬升
- 夜间辐射降温（雾/低云）
