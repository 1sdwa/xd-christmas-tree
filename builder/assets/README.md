# 收款码放置说明

把个人收款码图片放在这个目录：

- 微信收款码：`pay-wechat.png`
- 支付宝收款码：`pay-alipay.png`

建议尺寸 600×600 PNG，白底、二维码完整、不要裁掉边角。

放置前请先确认风险：本仓库是公开仓库，收款码会随页面一起公开。若不想公开个人收款码，可以改用有赞/微店等商品链接，或把收款码做成仅店主可替换的私有部署版本。

替换后在 `builder/pay.config.json` 中确认：

```json
{
  "wechatQr": "./assets/pay-wechat.png",
  "alipayQr": "./assets/pay-alipay.png",
  "demo": false
}
```

`demo: false` 时，如果对应收款码缺失，页面会禁用“我已完成支付”并提示“收款码未配置”。
