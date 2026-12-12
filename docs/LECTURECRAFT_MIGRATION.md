# LectureCraft → Lecture Video Studio migration

Target branch: `migration/lecturecraft-functional-parity`
Source: `abdouhamadouch/lecture-studio`
Target: `abdou842021/Lecture-vidoeo-studio`

## Migration rule

Port behavior into the target's Next.js/Remotion architecture. Do not copy the source TanStack/Supabase application wholesale, duplicate target features, or copy secrets/provider credentials.

## Added in this migration branch

- `lib/lecturecraft-parity.ts`
  - Scene visual-layer data model and create/sort/reorder/position/nudge operations.
  - Timeline construction, frame/time conversion, clip width and duration-resize calculations.
  - Scene duration extension helper for narration.
  - Validated immutable project command engine: add/update/delete/duplicate/move/merge/split/update project.
  - Bounded undo/redo history.
  - Deterministic pre-export scene review.
  - Project manifest containing scene order, layer definitions, and media attribution fields.
- `lib/lecturecraft-presets.ts`
  - Four lesson themes, WCAG-style contrast-ratio calculation, eight scene presets, and preset-to-scene conversion.

## Target features that already cover source capabilities (do not duplicate)

- AI lecture-to-video planning and scene generation: `lib/video-director.ts`.
- Multi-provider AI fallback: `lib/ai-provider.ts`.
- Stock media search and provider/licence metadata: `lib/media-search.ts`, `lib/media-matcher.ts`.
- Cloudflare image generation: `lib/media-matcher.ts`.
- Neural narration and timed word captions: `lib/tts.ts`, `lib/subtitles.ts`.
- MP4 production through Remotion/FFmpeg and the long-lecture renderer.
- ChatGPT bridge endpoints and OpenAPI schema.
- Current responsive editor, templates, undo/redo and local project backup.

## Still required before claiming full functional parity

1. Wire the new layer model into the actual editor scene type, inspector, canvas renderer, keyboard/pointer interactions, and Remotion composition. The new module is a core engine; it is not yet connected to the UI.
2. Replace or adapt the editor's existing scene mutation handlers to call the validated command engine. Confirm every command persists and undo/redo restore media consistently.
3. Integrate the imported presets/themes into the editor's template picker and renderer; add per-scene theme selection and contrast warnings.
4. Connect pre-export review to the actual export action and show actionable scene-level warnings/errors.
5. Connect project manifest generation to a user-visible JSON/manifest export and include complete asset credits/licence records.
6. Compare and port any remaining source-only media relevance/query ranking, asset persistence/recovery, and scene cue/timeline behavior after auditing their target equivalents.
7. Verify lecture import coverage. Source supports PDF, DOCX, PPTX, TXT, Markdown and CSV; target README currently advertises PDF, DOCX, PPTX and TXT. Markdown/CSV must be checked against the actual importer before being marked covered.
8. Audit source cloud project persistence and target asset storage together. Preserve target's current storage approach unless a missing durable save/reopen capability is proven.
9. Run typecheck, production build, unit tests, real browser workflows and real MP4 export on this branch. No feature is complete merely because its code exists.

## Explicit exclusions / unfinished source work

The source audit itself records unfinished OCR for scanned PDFs, legacy DOC/PPT conversion, large-file cloud processing/retry, reliable deployed provider configuration, fully automated media queue, word-aligned captions and durable server-side rendering. These are not source features ready to copy. They may be implemented in the target as separate enhancements.

## Current verification status

The new TypeScript modules were committed to this branch. No local install, typecheck, build, browser test, or MP4 export has yet been run in this environment. The migration is therefore in progress, not complete. Do not delete or archive the source repository until every item above is integrated and verified.


## دفعة النقل التالية — مطابقة الوسائط والسمات البصرية

أضيفت وحدتان مستقلتان من المصدر إلى الوجهة:

- `lib/lecturecraft-media.ts`: استخراج كلمات البحث العربية والإنجليزية، بناء استعلام المشهد، ترتيب نتائج الوسائط بحسب التداخل الدلالي والدقة ونسبة الأبعاد وترتيب المزوّد، ومنع الإرفاق التلقائي عندما لا يوجد تطابق وصفي كافٍ.
- `lib/lecturecraft-themes.ts`: سمات الدرس الأربع (فاتح واضح، أزرق هادئ، تباين مرتفع، ومحاضرة داكنة) مع لوحات المخططات وحساب نسبة التباين.

هذه الوحدات نُقلت إلى الوجهة لكنها لم تُربط بعد بواجهة البحث ومحرر السمات. لا تُعد هذه الدفعة إثباتاً لاكتمال المطابقة أو نجاح البناء؛ يلزم ربطها واختبارها في سياق التطبيق.


## دفعة ربط الطبقات بالمحرر والتصدير — 12 ديسمبر 2026

لم تعد الطبقات مجرد نموذج بيانات مستقل؛ أُنجز في هذه الدفعة:

- إضافة نوع الطبقة إلى أنواع مشاهد Remotion.
- تمرير الطبقات من بيانات المشروع إلى مشاهد Remotion أثناء تجهيز التصدير.
- عرض الطبقات المرئية فوق المشهد في فيديو MP4، مع مراعاة الترتيب والموضع والحجم واللون والشفافية والدوران والمحاذاة.
- التحقق من عدد الطبقات وحدود النص والأبعاد والمواضع والشفافية والأنواع قبل بدء مهمة التصدير.
- إضافة محرر طبقات إلى لوحة خصائص المشهد: إنشاء نص أو نداء بصري، تعديل النص والموضع والحجم والشفافية والألوان، تغيير ترتيب الطبقات وحذفها.

### ما لم يُختبر بعد

لم يُنفّذ حتى الآن تثبيت الحزم أو TypeScript build أو تصدير MP4 فعلي بعد هذه التعديلات. كما أن تحريك الطبقة بالسحب المباشر، وإدراج صور/ملصقات كطبقات مستقلة، وتكامل السمات مع كل عناصر المعاينة، ما زالت أعمالاً لاحقة. لذلك لا تزال حالة النقل **قيد التنفيذ**.


## دفعة استكمال الاستيراد — Markdown وCSV

أظهر التدقيق المباشر لملف الاستخراج أن الوجهة كانت تدعم PDF وDOCX وPPTX وTXT والصور، لكنها لا تقبل MD وCSV رغم دعمهما في المصدر. أضيف دعم قراءة MD وCSV كنص UTF-8 إلى واجهة الاستخراج، وأُضيف الامتدادان إلى نافذة رفع المحاضرات. تُحفظ علامات Markdown ومحتوى صفوف CSV كنص؛ لا يجري تنزيل الصور المضمنة أو تنفيذ صيغ الجداول. أضيفت رسائل توضيحية لهذا السلوك.


## دفعة مراجعة الجودة وملفات التسليم

أضيفت وحدة متوافقة مع نموذج مشاهد الوجهة تقوم بمراجعة بيانات المشاهد قبل التصدير، وتعرض الأخطاء المانعة والتنبيهات في مركز التصدير. أصبح التصدير يتوقف عند وجود أخطاء بنيوية، بينما تبقى التنبيهات إرشادية ولا تمنع المستخدم من المتابعة. يستطيع المستخدم فتح المشهد المرتبط بكل ملاحظة.

أضيف كذلك تنزيل:

- بيان مشروع JSON يتضمن ترتيب المشاهد ومددها والنصوص والطبقات وبيانات مصدر الوسائط والترخيص المتاحة، دون تضمين روابط blob المؤقتة.
- ملف اعتمادات وسائط نصي يجمع بيانات المؤلف والمزود والترخيص ورابط المصدر متى توفرت.

هذه الإضافة مكملة للنسخة الاحتياطية الحالية ولا تستبدلها. بيانات الاعتماد لا يمكن استنتاجها إذا لم يزوّدها مزود الوسائط أو المستخدم.


## دفعة دمج القوالب التعليمية في المحرر

أُضيفت قوالب LectureCraft التعليمية الثمانية إلى نافذة اختيار قوالب المشاهد الموجودة في الوجهة. يستطيع المستخدم تطبيق القالب على المشهد المحدد أو إنشاء مشهد جديد به. تتضمن القوالب الافتتاحية، والأفكار الرئيسة، والتعريف، وتسلسل العمليات، والمقارنة، والسبب والنتيجة، والمثال المحلول، ومراجعة الدرس. وتُطبّق معها ألوان السمة الأساسية وخصائص التخطيط والانتقال.

ملاحظة: هذه الدفعة تربط بيانات السمات والقوالب بإنشاء المشاهد وخصائصها، ولا تعني بعد أن كل عنصر بصري في جميع أنواع المشاهد يغيّر ألوانه تلقائياً وفق لوحة السمة؛ توحيد السمات على مستوى كل مكوّن في المعاينة والتصدير ما زال ضمن المتبقي.


### حماية مراجعة الجودة على الخادم

لم تعد الأخطاء المانعة تعتمد على واجهة المتصفح وحدها؛ أضيف الفحص نفسه إلى مسار بدء التصدير في الخادم بعد التحقق من بنية المشروع. يعيد الخادم HTTP 422 مع قائمة الأخطاء إذا احتوى المشروع على مشاهد فارغة أو معرفات مكررة أو مدد غير صالحة، وبذلك لا يمكن تجاوز شروط التصدير بمجرد استدعاء واجهة API مباشرة.


## دفعة تطبيق لوحة السمة في تصيير الفيديو — 12 ديسمبر 2026

أُضيفت لوحة السمة إلى عقد مشهد Remotion، وأصبح عامل التصدير يحلّ معرّف السمة المعتمد لكل مشهد إلى ألوان الخلفية والنص والنص الثانوي واللون البارز ولوحة المخططات. يستخدم مصيّر الفيديو هذه القيم عند رسم المشهد بدلاً من الاكتفاء بلون الخلفية الافتراضي؛ ويُشتق تعريف اللوحة في الخادم من معرّف السمة المعتمد، لا من ألوان يرسلها العميل.

لا تزال مطابقة المعاينة الحية داخل المحرر مع هذه اللوحة بحاجة إلى تدقيق منفصل؛ كما أن ألوان المخططات المتعددة لم تُوزّع بعد على كل عقدة بصورة مستقلة. يلزم إعادة فحص البناء واختبار MP4 بعد هذه الدفعة.

## تصحيح حالة التحقق — 12 ديسمبر 2026

اجتاز الالتزام `9080a7dadb3f20394bd00fe3995c01cd3305aa8e` فحص البناء واختبار الفيديو والصوت في GitHub Actions. هذا النجاح يخص ذلك الالتزام تحديداً، ولا يغطي تعديلات لوحة السمة اللاحقة.


## مطابقة لوحة السمة في المعاينة الحية — 12 ديسمبر 2026

أصبحت المعاينة داخل المحرر تقرأ السمة المحددة للمشهد من `getLessonTheme`، وتطبق خلفيتها ولون النص واللون البارز وحدود اللوحة على مساحة العرض. وبذلك صار اختيار السمة يؤثر في المعاينة وفي مسار Remotion النهائي، لا في بطاقة القالب وحدها.

ما يزال توزيع ألوان `diagramPalette` على كل عقدة في المخططات بحاجة إلى ربط مستقل، كما يلزم فحص التباين الفعلي فوق الوسائط الخلفية؛ ولا تُعد هذه الدفعة مكتملة التحقق حتى تنتهي اختبارات GitHub Actions على رأس الفرع الحالي.


## ألوان عقد المخططات — 12 ديسمبر 2026

نُقلت مطابقة `diagramPalette` إلى تصيير Remotion: يمرر المشهد لوحة السمة إلى مكوّن المخطط، وتُعيّن ألوان مستقلة متعاقبة للعقد والبطاقات والعناصر الزمنية وحدودها وعناوينها. إذا لم تتوفر لوحة في بيانات السمة، يعود المكوّن إلى اللون البارز للمشهد. لا تزال معاينة المخطط في المحرر بحاجة إلى مطابقة مرئية منفصلة، ويجب إعادة تشغيل اختبارات البناء وE2E على رأس الفرع بعد هذه الدفعة.

## تدقيق ملفات المصدر الإضافية

تمت مراجعة وحدات المصدر الخاصة باستخراج PDF/DOCX/PPTX/TXT/MD/CSV، وتوليد الوسائط، وتوليد التعليق الصوتي، ومحرك أوامر المشروع. توجد وظائف موازية جزئياً في الوجهة، لكن لا يجوز اعتبار تكامل مزودي الوسائط أو واجهة توليد الصور أو TTS مكتملاً بمجرد تشابه أسماء الوحدات؛ يلزم ربطها بعقود الوجهة الحالية ومصادقتها وتخزينها واختبارها قبل إعلان التكافؤ.


## ألوان عقد المخططات في المعاينة — 12 ديسمبر 2026

تحققت مراجعة مسار Remotion من أن `DiagramBlock` يستهلك بالفعل `scene.theme.diagramPalette` لتلوين عناصر المخطط. وأضيف الآن الربط المناظر في معاينة المحرر: تتلقى كل عقدة لونها من لوحة السمة المختارة، مع الرجوع إلى لون التمييز عند غياب اللوحة. بهذا تتقارب ألوان عقد المخطط بين المعاينة الحية والتصدير النهائي.

لا تزال هذه الدفعة بحاجة إلى اختبارات Actions على رأس الفرع، كما لم يُنفّذ بعد السحب المباشر للطبقات أو إضافة طبقات صور/ملصقات؛ ولا يُسجّل ذلك على أنه منقول.


## السحب المباشر للطبقات — 12 ديسمبر 2026

أضيف السحب المباشر لطبقات النص والتنبيه فوق معاينة المشهد. يعتمد التحويل على موضع المؤشر داخل حدود مساحة المعاينة، ويحوّل الإحداثيات إلى نسب مئوية محصورة بين 0 و100، مع التقاط المؤشر حتى لا ينقطع السحب عند مغادرة حدود الطبقة. الطبقات المقفلة لا تتحرك، وتبقى مواضعها قابلة للتحرير أيضاً عبر منزلقات الموضع في لوحة الخصائص. تنتقل المواضع نفسها إلى مسار Remotion الموجود.

## تدقيق وظائف المصدر التي لا تزال غير مكتملة

- لوحة ألوان المخططات: مطبقة بالفعل في معاينة المحرر عبر `diagramPalette`، وفي تصيير Remotion عبر `DiagramBlock`؛ لم تُكرر.
- استخراج PDF وDOCX وPPTX: لا تزال آلية الاستخراج الكاملة في المصدر غير منقولة؛ دعم MD وCSV الحالي في الوجهة لا يعادلها.
- توليد الصور عبر مزود الوسائط في المصدر: يلزم التحقق من تكافؤ الواجهة الخلفية الحالية قبل النقل.
- وظائف محرك الأوامر (الدمج والتقسيم وسجل التراجع/الإعادة): توجد أدوات متفرقة في الوجهة، لكن لم يثبت بعد تكامل جميع أوامر المصدر عبر واجهة واحدة.
- تحكمات الخط الزمني المباشرة (قص مدة المقطع بالسحب، وإعادة الترتيب، والاختصارات): لم يكتمل تدقيق تكافؤها في الواجهة الحالية.
- توليد الصوت في المصدر يستخدم Gemini TTS مع مصادقة وحدّ للنص؛ لا يُعد وجود مزودي الصوت الحاليين بديلاً مثبتاً حتى تُقارن حدود الطلبات وتخزين الملفات وسلوك الأخطاء.

لا يُعلن اكتمال النقل قبل تنفيذ هذه البنود واختبار مساراتها من الواجهة إلى الخادم والتصدير.
## دفعة إصلاح السحب وإكمال مطابقة الوسائط — 12 ديسمبر 2026

- رُبطت دالة تحويل موضع المؤشر الموجودة في محرك النقل بصفحة المحرر، وأضيف تحريك طبقات النص والنداء بلوحة المفاتيح باستخدام الأسهم، مع خطوة أكبر عند الضغط على Shift، واحترام قفل الطبقة.
- رُبط ترتيب الوسائط الدلالي فعلياً بمسار الإنتاج التلقائي؛ لم يعد اختيار الصورة أو الفيديو يعتمد على ترتيب المزود ودقته وحدهما. يجب أن تتجاوز النتيجة حدّ التطابق الوصفي، وإلا يُترك المشهد بلا وسائط تلقائية بدلاً من إرفاق نتيجة غير مناسبة.
- أصبح محرك المطابقة يراعي نسبة أبعاد الفيديو المطلوبة (16:9 أو 9:16 أو 1:1)، وتُمرر النسبة من إعدادات المحرر إلى مسار الإنتاج والخادم.
- أصلح استيراد `layerPositionFromPointer` الذي كان يمنع TypeScript من العثور على الدالة في بناء سابق.

### تحقق لاحق

أُرسل التزام الإصلاح إلى فرع النقل. يجب انتظار نتيجة بناء الإنتاج واختبار E2E على رأس الفرع الحالي؛ لا يُعلن نجاح هذه الدفعة قبل ظهور نتيجة خضراء.
## Timeline parity audit — 12 December 2026

Compared the source `src/video/timeline.ts` and `docs/TIMELINE_CONTROLS.md` with the target editor. These behaviors are already wired in the target UI and must not be reimplemented:

- Drag the right-edge trim handle with a live duration preview; pointer release commits one history entry and pointer cancellation discards the preview.
- Trim duration snaps to one-second increments, clamps to 1 second–30 minutes, and cannot shorten a scene below its attached narration duration plus the 350 ms tail.
- Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z / Ctrl/Cmd+Y undo and redo; Ctrl/Cmd+D duplicates; Alt+Up/Down reorders; Alt+Shift+Left/Right changes duration; Delete/Backspace removes a scene while preserving at least one scene.
- Shortcuts are suppressed while editing input, textarea, select, or contenteditable controls.

The target already exports the portable project manifest and media-credit report, and retains its own editor-native history implementation. The framework-independent command engine in `lib/lecturecraft-parity.ts` remains a reusable utility, not a replacement for the existing UI history.

### Current verification

- Build check passed on head `6bbda33ff261c34f59c97a82bbf098eccf05d0da`.
- End-to-end video/audio verification for that same head was still running at the last status check; no E2E success is claimed until it completes.


## تدقيق تكافؤ الاستيراد والصوت والحفظ — 12 ديسمبر 2026

### استيراد الملفات

أظهرت المقارنة المباشرة بين `src/lib/lecture-extract.ts` في المصدر و`app/api/documents/extract/route.ts` في الوجهة أن الوجهة تغطي بالفعل PDF وDOCX وPPTX وTXT وMD وCSV، وتضيف قراءة نص الصور عبر Gemini Vision OCR. كما تتضمن حدوداً لحجم الملف والنص، ورسائل تحذير عند فقدان العناصر المضمّنة أو النص غير القابل للاستخراج. لذلك لا حاجة إلى نقل مستخرج المصدر أو استبدال المسار الحالي.

الحد المتبقي: OCR للصور المنفردة لا يعني أن صفحات PDF الممسوحة ضوئياً تُعالج تلقائياً؛ ما زالت ملفات PDF التي لا تحتوي نصاً قابلاً للتحديد بحاجة إلى مسار OCR صريح. كما أن ملفات DOC/PPT القديمة غير مدعومة، وهو قيد موثق في الواجهة.

### الصوت والأصول

تملك الوجهة مسار TTS مستقلاً في `lib/tts.ts` مع أصوات Edge Neural وGroq، وتقسيم للنص الطويل، والتحقق من ملفات الصوت وإنتاج التوقيتات/التعليقات. وهو ليس نسخة من خدمة Gemini TTS في المصدر، ولا ينبغي استبداله بها. مسار المصدر يقيّد نص المشهد الواحد إلى 6000 حرف، بينما مسار الوجهة يقسم النص إلى مقاطع ويعالج النصوص الأطول.

لكن `lib/asset-store.ts` يحفظ ملفات TTS والصور المولّدة في مخزن ملفات محلي مع تنظيف بعد 12 ساعة. هذا تخزين مؤقت، ولا يثبت حفظاً دائماً بعد إعادة تشغيل الخدمة أو نقلها إلى نسخة استضافة أخرى. كما أن روابط blob المحلية لا تصلح للحفظ الدائم. لذلك تظل استعادة الوسائط بعد إعادة التحميل/إعادة التشغيل، وحفظها السحابي الدائم، فجوة معمارية مفتوحة وليست وظيفة منقولة بالكامل.

### مراجعة الجودة

الوجهة لديها بالفعل `inspectLecturePlan` ومراجعة قبل التصدير، وتوقف التصدير عند الأخطاء البنيوية. تغطي المراجعة المعرّفات والمدد والعناوين والنصوص والتعليقات الصوتية ومدتها والترجمات/التعليقات والطبقات والوسائط والتباين وتكرار الوسائط وتنوع أنواع المشاهد. لذلك لا حاجة إلى نسخ مكوّن `QualityReview.tsx` من المصدر. الفارق أن نموذج الوجهة أبسط في بنية المخططات؛ لا توجد بيانات عقد/وصلات مماثلة لنموذج مخطط المصدر كي تُنقل قواعد التحقق الخاصة بها حرفياً.

### تحقق النسخة الحالية

- رأس فرع النقل: `edee70e92d27cfb40228de1d3b681df9eb9bc226`.
- Build check: نجاح.
- End-to-End Video & Audio Verification: نجاح على الرأس نفسه.
- تضمنت خطوة E2E تشغيل TTS والوسائط وتصدير MP4 فعلي لدرس Present Continuous ورفع ناتج الاختبار.

هذا التحقق يثبت مسار العينة المختبر، ولا يثبت وحده كل صيغ الاستيراد أو جميع مزودي الصوت أو الاستمرارية الدائمة للملفات. لا يزال طلب الدمج مسودة، ولم يُدمج، ولم يُعدّل مستودع المصدر.

### البنود المفتوحة قبل إعلان اكتمال النقل

1. وضع حل دائم ومختبر لحفظ ملفات الصوت والصور والفيديو واستعادتها بعد إعادة تشغيل الخدمة، مع تحديد ما إذا كان سيستخدم قرصاً دائماً أو تخزيناً كائناً؛ لا تُنسخ أسرار Supabase ولا تُنشأ قاعدة بيانات دون مراجعة مستقلة.
2. إضافة مسار OCR اختياري لصفحات PDF المصورة، مع إبقاء النص المستخرج قابلاً للمراجعة والتحقق.
3. اختبار استيراد ملفات PDF/DOCX/PPTX وMD/CSV فعلياً عبر الواجهة، لا الاكتفاء بمراجعة الشيفرة.
4. اختبار أكثر من مزود صوت، والنصوص الطويلة، وفشل المزود والرجوع الاحتياطي، ثم التحقق من بقاء الأصول بعد إعادة تشغيل الخدمة عند اعتماد التخزين الدائم.
5. مراجعة واجهة معاينة المشهد مقابل الفيديو الناتج لكل أنواع المشاهد، لا درس القواعد وحده.


## تدقيق استمرارية ملفات المستخدم والنسخ الاحتياطي — 12 ديسمبر 2026

أُعيد فحص دورة حياة ملفات المستخدم من واجهة المحرر حتى التصدير:

- تُحفظ بيانات المشروع ومحتوى المشاهد في `localStorage` ضمن آخر 20 مشروعاً.
- ملفات الصور والفيديو والصوت التي يرفعها المستخدم تحفظ في حالة React ككائنات `File`، ويُنشأ لها رابط `blob:` للمعاينة. لا تُكتب هذه الملفات إلى IndexedDB أو مخزن دائم في المتصفح.
- عند إعادة فتح مشروع محفوظ، تُصفّر خرائط ملفات الوسائط المحلية؛ لذلك قد تبقى بيانات المشهد لكن يلزم إعادة إرفاق الملف الأصلي.
- ملف `.lecture.json` وبيان المشروع المحمول لا يضمان بايتات ملفات الوسائط. تُحذف روابط `blob:` عند التنظيف، كما أن روابط TTS المحلية قد تنتهي صلاحيتها.
- ملفات TTS والصور المولدة على الخادم محفوظة في مجلد مؤقت، وتنظف بعد 12 ساعة. هذا لا يضمن بقاءها بعد إعادة تشغيل خدمة الاستضافة أو تبديل الحاوية.
- أثناء تصدير MP4، تُرسل ملفات الوسائط المحلية الموجودة في ذاكرة المحرر ضمن طلب الرفع؛ لذلك ينجح التصدير في الجلسة التي ما زالت الملفات فيها متاحة، لكنه لا يعالج استعادة الملف لاحقاً.

### قرار التنفيذ

لا يُفعّل تخزين دائم على الخادم قبل تحديد مزود تخزين دائم وإعداداته؛ كما أن قرص Render الدائم ليس افتراضاً متاحاً لخطة مجانية. البديل المحلي المناسب هو IndexedDB لحفظ ملفات المستخدم في جهازه، مع إبقاء التخزين السحابي الدائم خياراً منفصلاً يتطلب مزوداً وصلاحيات واضحة. لم يُنفّذ أي تغيير تخميني في هذا الالتزام.

### حالة النسخ الاحتياطي

يجب وصف النسخة الحالية بأنها نسخة احتياطية لبيانات المشروع وبنيته، لا نسخة مكتملة ذاتياً تشمل جميع الصور والفيديوهات والصوتيات. وتبقى استعادة ملفات الوسائط من النسخة وحدها غير ممكنة ما لم تكن الملفات متاحة خارجها.


## حفظ الوسائط محلياً واستعادتها — 12 ديسمبر 2026

- أضيف `lib/local-media-store.ts` كمخزن IndexedDB مستقل للملفات المرفقة بالمشاهد، بمفتاح مركب من المشروع والمشهد ونوع الوسيط.
- رُبط رفع الصور والفيديو والصوت بحفظ الملف محلياً قبل تحديث المعاينة؛ إذا فشل الحفظ تظهر رسالة بدلاً من الإيحاء بأن الملف أصبح محفوظاً.
- عند فتح المشروع أو تبديله، تُستعاد الملفات المسجلة في IndexedDB وتُنشأ روابط معاينة جديدة، كما تُعاد ملفات الوسائط إلى قوائم الملفات التي تُرسل مع تصدير MP4.
- حذف المشروع يحاول حذف ملفاته المحلية المرتبطة به.
- هذا التخزين خاص بالمتصفح والجهاز الحاليين؛ لا يزامن الوسائط بين الأجهزة، وقد يمسح المستخدم بيانات الموقع أو المتصفح هذه الملفات. لم يُضف تخزين سحابي أو قرص دائم إلى Render.
- لا تزال موسيقى الخلفية وملفات الوسائط التي تأتي من روابط خادمية/مزوّد خارجي خارج نطاق مخزن الملفات المرفقة هذا. يلزم اختبار دورة الحفظ وإعادة الفتح والتصدير في المتصفح قبل إعلان اكتمالها.

## نسخ الوسائط عند تكرار المشهد — 12 ديسمبر 2026

عند تدقيق دورة حياة الوسائط المحلية ظهر أن زر تكرار المشهد ينسخ بيانات المشهد فقط، بينما ملفات الصورة/الفيديو والصوت محفوظة في IndexedDB بمفتاح مرتبط بمعرّف المشهد؛ لذلك لم يكن المشهد المكرر يملك سجلات ملفات مستقلة، وقد يفقد ملفه عند التصدير أو عند حذف المشهد الأصلي.

أضيفت دالة `copySceneMedia` لنسخ سجلات ملفات المشهد إلى معرّف المشهد الجديد داخل IndexedDB، وربطها بعملية التكرار في المحرر. ينشئ المشهد المكرر روابط معاينة مستقلة من الملفات المنسوخة، ويضاف الملف إلى خرائط الوسائط المرسلة إلى التصدير. إذا فشل نسخ الملف، لا يُنشأ مشهد مكرر ناقص بصمت، بل تظهر رسالة خطأ.

هذه الدفعة أضيفت إلى رأس الفرع الحالي؛ يلزم أن تنتهي اختبارات GitHub Actions عليه قبل اعتبارها متحققة.

## استمرارية موسيقى الخلفية — 12 ديسمبر 2026

كانت موسيقى الخلفية تُحفظ في حالة React فقط، ولذلك كانت تضيع عند إعادة تحميل الصفحة أو الانتقال إلى مشروع آخر ثم العودة إليه، رغم حفظ مستوى الصوت في بيانات المشروع.

أضيف نوع وسيط مستقل `music` في مخزن IndexedDB مع معرّف مشروع ومفتاح ثابت لا يتداخل مع معرّفات المشاهد. أصبح اختيار الموسيقى يحفظ الملف محلياً قبل إظهار نجاح الإرفاق، وتستعيد عملية فتح المشروع الملف الخاص به، كما يحذف أمر Clear الموسيقى من التخزين المحلي أيضاً. لا يؤثر ذلك في ملفات الصوت السردي المرتبطة بالمشاهد.

هذا حفظ محلي على المتصفح والجهاز، وليس مزامنة سحابية. تبقى الموسيقى غير متاحة على جهاز آخر، وقد تُحذف إذا أزال المستخدم بيانات الموقع. يجب انتظار فحوص CI على رأس الفرع قبل اعتماد الدفعة.
