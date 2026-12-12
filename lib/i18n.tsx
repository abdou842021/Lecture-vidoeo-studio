"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

const en = {
  appName: "Lecture Video Studio",
  tagline: "Turn lecture materials into clear teaching videos.",
  signIn: "Sign in",
  signUp: "Create owner account",
  signOut: "Sign out",
  email: "Email",
  password: "Password",
  privateWorkspace: "Private workspace — only the owner can sign in and see files.",
  checkEmail: "Check your email to confirm your account, then sign in.",
  haveAccount: "Already have an account? Sign in",
  noAccount: "First time here? Create the owner account",
  projects: "Projects",
  settings: "Settings",
  newProject: "New project",
  openDemo: "Open demo project",
  demo: "Demo",
  demoNotice: "Demo data — sample content only. Nothing here was produced by AI or a render service.",
  noProjects: "No projects yet. Upload a lecture to start.",
  updated: "Updated",
  projectTitle: "Project title",
  language: "Video language",
  aspectRatio: "Aspect ratio",
  uploadMaterials: "Upload lecture materials",
  dropHint: "Drop PDF, DOCX, PPTX, TXT or images here, or choose files",
  chooseFiles: "Choose files",
  createProject: "Create project",
  creating: "Creating…",
  removeFile: "Remove file",
  storyboard: "Storyboard",
  editor: "Editor",
  export: "Export",
  sourceFiles: "Source files",
  extracted: "Extracted text",
  extractionPending: "Waiting for an extraction service",
  extractionDone: "Text extracted in browser",
  generateScript: "Generate script with AI",
  providerMissing: "No AI provider connected yet. Configure one in Settings.",
  scenes: "Scenes",
  addScene: "Add scene",
  deleteScene: "Delete scene",
  sceneTitle: "Scene title",
  script: "Narration script",
  bullets: "On-screen points (one per line)",
  saveStoryboard: "Save storyboard",
  openEditor: "Open editor",
  saved: "Saved",
  saving: "Saving…",
  unsaved: "Unsaved changes",
  save: "Save",
  undo: "Undo",
  redo: "Redo",
  preview: "Preview",
  play: "Play",
  pause: "Pause",
  library: "Library",
  files: "Files",
  media: "Media",
  templates: "Templates",
  projectSettings: "Project settings",
  inspector: "Inspector",
  timeline: "Timeline",
  trackScenes: "Scenes",
  trackVisuals: "Visuals",
  trackNarration: "Narration",
  trackCaptions: "Captions",
  trackMusic: "Music",
  layout: "Layout",
  duration: "Duration",
  seconds: "s",
  caption: "Subtitle text",
  visualKind: "Visual type",
  visualDescription: "Describe the diagram or illustration",
  generateVisual: "Generate visual",
  generateNarration: "Generate narration",
  voice: "Voice",
  musicTrack: "Background music",
  noMusic: "No music added. Music library not connected.",
  collapse: "Collapse panel",
  expand: "Expand panel",
  previewNote: "Preview is a slide simulation without audio.",
  exportSettings: "Export settings",
  resolution: "Resolution",
  burnSubtitles: "Burn subtitles into video",
  startRender: "Queue MP4 render",
  renderJobs: "Render jobs",
  noJobs: "No render jobs yet.",
  renderWorkerMissing: "No render worker is connected. Jobs stay queued until one is deployed.",
  costNote: "Cloud storage, AI calls and long video rendering may have quotas or costs.",
  integrations: "Integrations",
  notConnected: "Not connected",
  interfaceLanguage: "Interface language",
  back: "Back",
  notFound: "Project not found",
  emptyScenes: "No scenes yet. Add one to start.",
  layoutTitle: "Title",
  layoutBullets: "Key points",
  layoutDiagram: "Diagram",
  layoutImage: "Image",
  layoutQuote: "Quote",
  visualNone: "None",
  visualDiagram: "Diagram",
  visualIllustration: "Illustration",
  diagramPlaceholder: "Diagram placeholder — not generated",
  selectSomething: "Select a scene or timeline item to edit it.",
  demoReadOnly: "Demo projects can't be saved or rendered.",
  status: "Status",
  queued: "Queued",
} as const;

export type TKey = keyof typeof en;

const ar: Record<TKey, string> = {
  appName: "استوديو فيديو المحاضرات",
  tagline: "حوّل مواد المحاضرة إلى فيديوهات تعليمية واضحة، في السحابة.",
  signIn: "تسجيل الدخول",
  signUp: "إنشاء حساب المالك",
  signOut: "تسجيل الخروج",
  email: "البريد الإلكتروني",
  password: "كلمة المرور",
  privateWorkspace: "مساحة خاصة — المالك وحده يستطيع الدخول ورؤية الملفات.",
  checkEmail: "تحقق من بريدك لتأكيد الحساب، ثم سجّل الدخول.",
  haveAccount: "لديك حساب؟ سجّل الدخول",
  noAccount: "أول مرة؟ أنشئ حساب المالك",
  projects: "المشاريع",
  settings: "الإعدادات",
  newProject: "مشروع جديد",
  openDemo: "افتح المشروع التجريبي",
  demo: "تجريبي",
  demoNotice: "بيانات تجريبية — محتوى نموذجي فقط. لم يُنتج أي شيء هنا بالذكاء الاصطناعي أو خدمة تصيير.",
  noProjects: "لا توجد مشاريع بعد. ارفع محاضرة للبدء.",
  updated: "آخر تحديث",
  projectTitle: "عنوان المشروع",
  language: "لغة الفيديو",
  aspectRatio: "نسبة الأبعاد",
  uploadMaterials: "رفع مواد المحاضرة",
  dropHint: "اسحب ملفات PDF أو DOCX أو PPTX أو TXT أو صور هنا، أو اختر الملفات",
  chooseFiles: "اختر الملفات",
  createProject: "إنشاء المشروع",
  creating: "جارٍ الإنشاء…",
  removeFile: "إزالة الملف",
  storyboard: "لوحة القصة",
  editor: "المحرر",
  export: "التصدير",
  sourceFiles: "الملفات المصدرية",
  extracted: "النص المستخرج",
  extractionPending: "بانتظار خدمة الاستخراج",
  extractionDone: "تم استخراج النص في المتصفح",
  generateScript: "إنشاء النص بالذكاء الاصطناعي",
  providerMissing: "لم يُربط مزوّد ذكاء اصطناعي بعد. اضبطه من الإعدادات.",
  scenes: "المشاهد",
  addScene: "إضافة مشهد",
  deleteScene: "حذف المشهد",
  sceneTitle: "عنوان المشهد",
  script: "نص التعليق الصوتي",
  bullets: "النقاط المعروضة (سطر لكل نقطة)",
  saveStoryboard: "حفظ لوحة القصة",
  openEditor: "فتح المحرر",
  saved: "محفوظ",
  saving: "جارٍ الحفظ…",
  unsaved: "تغييرات غير محفوظة",
  save: "حفظ",
  undo: "تراجع",
  redo: "إعادة",
  preview: "معاينة",
  play: "تشغيل",
  pause: "إيقاف مؤقت",
  library: "المكتبة",
  files: "الملفات",
  media: "الوسائط",
  templates: "القوالب",
  projectSettings: "إعدادات المشروع",
  inspector: "الخصائص",
  timeline: "الخط الزمني",
  trackScenes: "المشاهد",
  trackVisuals: "المرئيات",
  trackNarration: "التعليق الصوتي",
  trackCaptions: "الترجمة",
  trackMusic: "الموسيقى",
  layout: "التخطيط",
  duration: "المدة",
  seconds: "ث",
  caption: "نص الترجمة",
  visualKind: "نوع المرئي",
  visualDescription: "صف المخطط أو الرسم التوضيحي",
  generateVisual: "إنشاء المرئي",
  generateNarration: "إنشاء التعليق الصوتي",
  voice: "الصوت",
  musicTrack: "موسيقى الخلفية",
  noMusic: "لا توجد موسيقى. مكتبة الموسيقى غير مرتبطة.",
  collapse: "طيّ اللوحة",
  expand: "توسيع اللوحة",
  previewNote: "المعاينة محاكاة شرائح بدون صوت.",
  exportSettings: "إعدادات التصدير",
  resolution: "الدقة",
  burnSubtitles: "دمج الترجمة في الفيديو",
  startRender: "إضافة تصيير MP4 إلى الطابور",
  renderJobs: "مهام التصيير",
  noJobs: "لا توجد مهام تصيير بعد.",
  renderWorkerMissing: "لا توجد خدمة تصيير مرتبطة. تبقى المهام في الطابور حتى يتم نشر واحدة.",
  costNote: "التخزين السحابي واستدعاءات الذكاء الاصطناعي والتصيير الطويل قد تكون لها حصص أو تكاليف.",
  integrations: "التكاملات",
  notConnected: "غير مرتبط",
  interfaceLanguage: "لغة الواجهة",
  back: "رجوع",
  notFound: "المشروع غير موجود",
  emptyScenes: "لا توجد مشاهد بعد. أضف مشهدًا للبدء.",
  layoutTitle: "عنوان",
  layoutBullets: "نقاط رئيسية",
  layoutDiagram: "مخطط",
  layoutImage: "صورة",
  layoutQuote: "اقتباس",
  visualNone: "لا شيء",
  visualDiagram: "مخطط",
  visualIllustration: "رسم توضيحي",
  diagramPlaceholder: "عنصر نائب للمخطط — لم يُنشأ",
  selectSomething: "اختر مشهدًا أو عنصرًا من الخط الزمني لتعديله.",
  demoReadOnly: "لا يمكن حفظ المشاريع التجريبية أو تصييرها.",
  status: "الحالة",
  queued: "في الطابور",
};

export type Lang = "en" | "ar";
const dicts: Record<Lang, Record<TKey, string>> = { en, ar };

interface I18nValue {
  lang: Lang;
  dir: "ltr" | "rtl";
  setLang: (l: Lang) => void;
  t: (k: TKey) => string;
}

const I18nContext = createContext<I18nValue | null>(null);
const STORAGE_KEY = "lvs-lang";

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "ar" || stored === "en") setLangState(stored);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    window.localStorage.setItem(STORAGE_KEY, l);
  }, []);

  const value = useMemo<I18nValue>(
    () => ({ lang, dir: lang === "ar" ? "rtl" : "ltr", setLang, t: (k) => dicts[lang][k] }),
    [lang, setLang],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider");
  return ctx;
}
