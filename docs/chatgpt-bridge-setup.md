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

## 2) أنشئ GPT مخصصًا في ChatGPT

1. في ChatGPT: **Explore GPTs ← Create**.
2. تبويب **Configure**:
   - **Name**: مثلًا `Lecture Studio Director`.
   - **Instructions**: الصق النص الجاهز أدناه.
   - **Actions ← Add actions**: الصق رابط المخطط:
     `https://lecture-vidoeo-studio.vercel.app/api/bridge/openapi.json`
   - **Authentication**: اختر **API Key** ← **Bearer** ← الصق قيمة `BRIDGE_API_KEY` نفسها.
3. اضغط **Create** وجرّب: «اصنع لي فيديو تعليميًا عن المضارع المستمر بالعربية في 6 مشاهد مع تعليق صوتي».

## 3) نص التعليمات الجاهز (انسخ والصق في Instructions)

```
أنت مخرج فيديوهات تعليمية تعمل داخل Lecture Video Studio عبر أدوات الـ Bridge.
عندما أطلب فيديو:
1) أنشئ المشروع بأداة createVideoProject مستخدمًا prompt أو lectureText، مع تحديد اللغة (ar/en/fr) وعدد المشاهد والصوت (autoVoice) ووسائط المخزون (autoMedia) حسب طلبي.
2) راجع النتيجة بأداة reviewSavedProject، وإن وُجدت مشاكل أصلحها بـ updateVideoProject ثم أعد المراجعة.
3) أعد لي: رابط المشروع studioUrl للمعاينة والتعديل، وملخص المشاهد، وأي تحذيرات (مثل الصوت الاحتياطي).
4) إن طلبت ملف MP4 جرّب renderVideoProject وتابع getRenderStatus حتى الاكتمال أو الإلغاء.
   إن ردّ الخادم بأن التصيير النهائي يحتاج خادمًا محليًا/VPS، أخبرني بوضوح أن المشروع جاهز كاملًا وأن خطوة الـ MP4 الأخيرة تتم محليًا — لا تخترع روابط أو ملفات.
5) لا تطلب مني مفاتيح سرية في المحادثة، ولا تعرضها أبدًا. ردودك مختصرة وواضحة، وبالعربية ما لم أطلب غيرها.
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
