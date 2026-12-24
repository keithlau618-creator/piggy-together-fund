# 猪猪一起花 · 共同基金账本

手机优先的共同基金 PWA，使用粉色和淡黄色马卡龙配色、Lulu Pig 图标、开场动画与轻量微交互。

## 打开和同步

部署到 HTTPS 后，可在 iPhone Safari 选择「分享 → 加入主屏幕」，Android Chrome 选择「安装应用」。账本由 Supabase 登录保护，两部手机使用同一共同账号；更改立即同步，另一台手机开着 app 时通过实时更新接收，回到前台时会刷新。未连接云端时，数据仅在当前浏览器本机保存。

## 云端设置

1. 在 Supabase 建立免费项目，并在 SQL Editor 运行 `supabase-schema.sql`。
2. 建立共同账本登录账号，并在 Database → Publications 为 `shared_fund_state` 启用 `supabase_realtime`。
3. 在 app 点击「连接同步」，输入 Supabase Project URL、anon/public key 和共同账号。
4. 第一次连接后，在预算设置中输入你们自己的每月类别额度。预算数字不放在公开网站代码里。

GitHub Pages 的静态网站地址可公开访问；实际账本数据留在 Supabase，并由登录与 RLS 规则保护。Supabase 免费项目有使用额度限制，且长期低活动项目可能暂停。
