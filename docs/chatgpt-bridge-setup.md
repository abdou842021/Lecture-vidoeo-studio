# ربط ChatGPT بالمشروع (Lecture Studio Bridge)

الهدف: تتحدث مع ChatGPT في محادثتك الخاصة (Custom GPT)، وهو ينشئ المشاريع
والمشاهد والتعليق الصوتي داخل Lecture Video Studio عبر الـ Bridge الآمن —
دون وسيط بشري.

## 1) فعّل الـ Bridge على الاستضافة

1. في Vercel: افتح مشروع `lecture-vidoeo-studio` ← **Settings ← Environment Variables**.
2. أضف متغيرًا باسم `BRIDGE_API_KEY` بقيمة سرية طويلة (16 حرفًا على الأقل،
   مولّدة عشوائيًا واحفظها في مدير كلمات مرور — لا تشاركها في المحادثات أبدًا).
3. أعد النشر (Deployments ← Redeploy، أو أي دفع جديد إلى `main`).

بدون هذا المفتاح يرفض الـ Bridge كل الطلبات (401) — وهذا مقصود أمنيًا.

## 2) اربط ChatGPT بالمشروع عبر MCP (الطريق الحالي)

> ملاحظة 2026: أوقفت OpenAI إنشاء Custom GPTs جديدة (تقاعدت في
> 11 ديسمبر 2026) واستبدلتها بالتطبيقات/الموصّلات عبر MCP. لذلك الطريق
> الحالي هو موصّل MCP مباشر إلى موقعك — يعمل من **أي محادثة عادية** في
> ChatGPT. (رابط OpenAPI في القسم 1 ما زال صالحًا للمساعدين الآخرين وللاستخدام اليدوي.)

المشروع يعرّض خادم MCP عن بُعد على نفس النطاق:
`https://lecture-vidoeo-studio.vercel.app/api/mcp`
(17 أداة studio_*، محمي بنفس مفتاح الـ Bridge).

1. في ChatGPT (سطح المكتب/الويب): **Settings ← Apps & Connectors ← Advanced**.
2. فعّل **Developer mode**.
3. اضغط **Create app** واملأ:
   - **Name**: `Lecture Studio`
   - **MCP server URL**: `https://lecture-vidoeo-studio.vercel.app/api/mcp`
   - **Authentication**: API key (Bearer) ← الصق قيمة `BRIDGE_API_KEY` نفسها.
4. احفظ التطبيق.

## 3) الاستخدام من أي محادثة

افتح محادثة عادية جديدة، اضغط **+** (أو أدوات التطبيقات) واختر تطبيق
**Lecture Studio**، ثم اكتب طلبك بالعربية، مثالًا:

> «اصنع لي فيديو تعليميًا عن المضارع المستمر بالعربية في 6 مشاهد مع تعليق صوتي،
> ثم راجعه وأصلح أي مشاكل وأعد لي رابط المشروع»

سيرى الأدوات (studio_create_video، studio_review_project،
studio_update_scene، studio_render_video...) ويستدعيها بنفسه. التعليمات
التالية تُكتب في رسالة الطلب عند الحاجة:

```
عندما أطلب فيديو: 1) أنشئ المشروع بـ studio_create_video (prompt أو lectureText + اللغة + عدد المشاهد + الصوت) حسب طلبي. 2) راجعه بـ studio_review_project وأصلح بـ studio_update_project/studio_update_scene ثم أعد المراجعة. 3) أعد لي studioUrl وملخص المشاهد والتحذيرات. 4) إن طلبت MP4 استخدم studio_render_video وتابع studio_render_status؛ إن قال الخادم إن التصيير يحتاج خادمًا محليًا أخبرني أن المشروع جاهز وأن الخطوة الأخيرة محلية — لا تخترع روابط. لا تعرض مفاتيح سرية أبدًا. ردودك مختصرة وبالعربية.
```

## 4) ملاحظة مهمة عن تصيير MP4

- على Vercel: إنشاء المشاريع والوسائط والتعليق الصوتي والمحتوى يعمل كاملًا، أما
  **تصيير MP4 النهائي لا يعمل داخل Vercel serverless** (يحتاج CPU وChrome/FFmpeg) —
  هذا تصميم موثق في `docs/deploy-vercel.md`.
- للاستقلالية الكاملة لاحقًا: شغّل نفس التطبيق على جهازك أو VPS صغير
  (`npm run build && npm start`) واجعله في متناول عام (نفق HTTPS مثل Cloudflare Tunnel)،
  ثم وجّه Actions في الـ GPT إلى رابط OpenAPI الخاص بذلك الخادم — عندها يصيّر الـ GPT الـ MP4 وينزّله بنفسه.

## بديل آخر: عميل MCP

نفس القدرات متاحة كأدوات MCP (17 أداة) لأي عميل يدعم MCP:
شغّل `npm run mcp` مع البيئة `LECTURE_STUDIO_URL` و`BRIDGE_API_KEY`.
