import { FormEvent, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  CircleHelp,
  Copy,
  Facebook,
  Instagram,
  Mail,
  Menu,
  Minus,
  PackageCheck,
  Plus,
  ShieldCheck,
  Truck,
  X,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { formatBangladeshDate } from "@/lib/time";
import { META_CONTENT_ID, trackInitiateCheckoutOnce, trackMetaEvent } from "@/lib/metaPixel";

export const STORE_CONFIG = {
  bookName: "AI সহজপাঠ",
  bookKicker: "Practical skills for everyday life",
  bookDescription:
    "Practical skills for technology, study, fitness, finance, and the connections that make everyday life work better.",
  bookPrice: 299,
  originalPrice: 399,
  insideDhakaCharge: 60,
  outsideDhakaCharge: 100,
  bkashNumber: "01908579453",
  contactNumber: "+880 1603453483",
  whatsAppNumber: "8801603453483",
  email: "info.curiobd@gmail.com",
  socialLinks: {
    instagram: "https://www.instagram.com/curiobd_official/",
    facebook: "https://www.facebook.com/profile.php?id=61593414137387",
  },
  logoSrc: "/images/logo.png",
  coverSrc: "/images/coverpage.png?v=2",
  ambientSrc: "/manus-storage/lumen-ambient-texture_0d58c35b.png",
  authors: [
    {
      name: "Shahnewaz Hossain",
      role: "প্রতিষ্ঠাতা",
      initials: "SH",
      portraitSrc: "/images/snz.jpg",
      bio: "শাহনেওয়াজ হোসেন বুয়েটের CSE বিভাগের একজন শিক্ষার্থী এবং প্রযুক্তি, শেখা ও ব্যক্তিগত উন্নয়নে আগ্রহী। তরুণদের নতুন কিছু শিখতে, প্রয়োজনীয় দক্ষতা অর্জন করতে এবং নিজেদের জীবনকে আরও সুন্দরভাবে গড়ে তুলতে উৎসাহিত করাই তাঁর লক্ষ্য।",
    },
    {
      name: "Md Atikuzzaman",
      role: "সহ-প্রতিষ্ঠাতা",
      initials: "AC",
      portraitSrc: "/images/navid.jpg",
      bio: "আতীকুজ্জামান বুয়েটের CSE বিভাগের একজন শিক্ষার্থী। তরুণরা যেন নিজেদের চিন্তাভাবনা কাজে লাগাতে পারে, নতুন দক্ষতা শিখতে পারে এবং নিজেদের স্বপ্নের পথে এগিয়ে যেতে পারে, সেই চেষ্টায় তিনি বিশ্বাসী।",
    },
  ],
};

type DeliveryLocation = "dhaka" | "outside";
type PaymentMethod = "cod" | "bkash";
type FormState = {
  fullName: string;
  phone: string;
  email: string;
  address: string;
  location: DeliveryLocation;
  quantity: number;
  note: string;
  payment: PaymentMethod;
  bkashNumber: string;
  transactionId: string;
};
type OrderRecord = FormState & {
  orderId: string;
  bookPrice: number;
  deliveryCharge: number;
  total: number;
  paymentStatus: string;
  orderStatus: string;
  orderDate: string;
  lastUpdated: string;
};

const emptyForm: FormState = {
  fullName: "",
  phone: "",
  email: "",
  address: "",
  location: "dhaka",
  quantity: 1,
  note: "",
  payment: "cod",
  bkashNumber: "",
  transactionId: "",
};

function money(value: number) {
  return `৳${value.toLocaleString("bn-BD")}`;
}

function scrollToSection(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

const metaProductParams = () => ({
  content_name: STORE_CONFIG.bookName,
  content_ids: [META_CONTENT_ID],
  content_type: "product",
  value: STORE_CONFIG.bookPrice,
  currency: "BDT",
});

function trackInitiateCheckout() {
  trackInitiateCheckoutOnce({ ...metaProductParams(), num_items: 1 });
}

/** Every "order now" entry point: tracks InitiateCheckout (once) and scrolls to the form. */
function goToOrder() {
  trackInitiateCheckout();
  scrollToSection("order");
}

function Logo() {
  return (
    <span className="flex items-center gap-2" aria-label="Curio">
      <img src={STORE_CONFIG.logoSrc} alt="" className="h-8 w-7 object-contain sm:h-10 sm:w-9" />
      <span className="font-display text-[22px] sm:text-[26px] font-extrabold leading-none tracking-[-.04em] text-[#10322a]">Curio</span>
    </span>
  );
}

function SectionIntro({ label, title, কপি, center = false }: { label: string; title: string; কপি?: string; center?: boolean }) {
  return (
    <div className={`max-w-2xl ${center ? "mx-auto text-center" : ""}`}>
      <span className="eyebrow">{label}</span>
      <h2 className="mt-3 font-display text-[24px] font-extrabold leading-[1.3] text-[#10322a] sm:mt-4 sm:text-[42px]">{title}</h2>
      {কপি && <p className={`mt-3 text-[15px] leading-7 text-[#3d544b] sm:mt-4 sm:text-[17px] sm:leading-8 ${center ? "mx-auto" : ""} max-w-xl`}>{কপি}</p>}
    </div>
  );
}

function FieldLabel({ children, optional = false }: { children: React.ReactNode; optional?: boolean }) {
  return (
    <label className="mb-1.5 block font-display text-[15px] font-bold text-[#10322a] sm:mb-2 sm:text-[16px]">
      {children} {optional && <span className="text-[13px] font-medium text-[#5a6e66] sm:text-[14px]">(ঐচ্ছিক)</span>}
    </label>
  );
}

function ErrorText({ message }: { message?: string }) {
  return message ? <p className="mt-2 text-[14px] font-medium text-[#b9382d]">{message}</p> : null;
}

function BookCover({ small = false }: { small?: boolean }) {
  return (
    <div className={`relative overflow-hidden bg-white ${small ? "w-[64px] aspect-[1413/2000] rounded-md shadow-[0_8px_20px_rgba(16,50,42,.18)]" : "w-[min(50vw,210px)] aspect-[1413/2000] rounded-[10px] shadow-[0_30px_60px_-12px_rgba(16,50,42,.35),0_12px_24px_-8px_rgba(16,50,42,.2)] sm:w-[340px]"}`}>
      <img src={STORE_CONFIG.coverSrc} alt={`${STORE_CONFIG.bookName} by Shahnewaz Hossain`} className="absolute inset-0 h-full w-full object-cover" />
      {!small && <div className="pointer-events-none absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/20 to-transparent" />}
    </div>
  );
}

function Header({ menuOpen, setMenuOpen }: { menuOpen: boolean; setMenuOpen: (open: boolean) => void }) {
  const links = [
    { label: "অর্ডার করুন", id: "order" },
    { label: "অর্ডার ট্র্যাক", id: "tracking", href: "/track-order" },
    { label: "আমাদের সম্পর্কে", id: "about" },
  ];
  const go = (link: (typeof links)[number]) => {
    if (link.href) window.location.assign(link.href);
    else if (link.id === "order") goToOrder();
    else scrollToSection(link.id);
    setMenuOpen(false);
  };
  return (
    <header className="sticky top-0 z-50 border-b border-[#d6e8df]/80 bg-white/90 backdrop-blur-xl">
      <div className="container flex h-[60px] items-center sm:h-[70px] justify-between gap-4">
        <button onClick={() => scrollToSection("top")} aria-label="শুরুতে যান">
          <Logo />
        </button>
        <nav className="hidden items-center gap-1 md:flex">
          {links.map((link) => (
            <button key={link.id} onClick={() => go(link)} className="rounded-full px-4 py-2 font-display text-[16px] font-semibold text-[#2c463d] transition hover:bg-[#eaf6f0] hover:text-[#0f6b53]">
              {link.label}
            </button>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <button onClick={goToOrder} className="btn-primary hidden !px-5 !py-2.5 !text-[15px] sm:inline-flex">
            অর্ডার · {money(STORE_CONFIG.bookPrice)}
          </button>
          <button className="rounded-full border border-[#d6e8df] p-2 text-[#10322a] transition hover:border-[#168568]/60 hover:text-[#168568] md:hidden" onClick={() => setMenuOpen(!menuOpen)} aria-label={menuOpen ? "মেনু বন্ধ করুন" : "মেনু খুলুন"} aria-expanded={menuOpen}>
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
      {menuOpen && (
        <div className="border-t border-[#d6e8df] bg-white px-5 pb-4 pt-2 shadow-[0_16px_30px_rgba(16,50,42,.08)] md:hidden">
          {links.map((link) => (
            <button key={link.id} onClick={() => go(link)} className="flex w-full items-center gap-3 border-b border-[#eef5f1] py-3.5 text-left font-display text-[16px] font-semibold text-[#10322a] last:border-0">
              {link.label}<ArrowRight className="ml-auto h-4 w-4 text-[#168568]" />
            </button>
          ))}
        </div>
      )}
    </header>
  );
}

function Hero() {
  const handleFillUpFormClick = goToOrder;

  return (
    <section id="top" className="hero-bg relative isolate overflow-hidden">
      <div className="container grid items-center gap-7 py-8 sm:gap-12 sm:py-16 lg:min-h-[min(calc(100vh-70px),820px)] lg:grid-cols-[1.05fr_.95fr] lg:gap-10 lg:py-20">
        <div className="reveal order-2 text-center lg:order-1 lg:text-left">
          <h1 className="font-display text-[38px] font-extrabold leading-[1.15] text-[#10322a] sm:text-[64px] lg:text-[76px]">
            <span className="text-gradient">AI</span> সহজপাঠ
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-[15px] leading-7 text-[#3d544b] sm:mt-5 sm:text-[20px] sm:leading-8 lg:mx-0">
            কৃত্রিম বুদ্ধিমত্তাকে সহজ বাংলায় বুঝুন, আর আপনার প্রতিদিনের জীবনকে সহজ করুন।
          </p>

          <div className="mt-5 flex flex-wrap items-end justify-center gap-x-2.5 gap-y-2 sm:mt-8 sm:gap-x-3 lg:justify-start">
            <del aria-label={`আগের দাম ${money(STORE_CONFIG.originalPrice)}`} className="pb-0.5 font-display text-[22px] font-bold leading-none text-[#8a9a93] decoration-[#d14343] decoration-2 sm:pb-1 sm:text-[28px]">{money(STORE_CONFIG.originalPrice)}</del>
            <span className="font-display text-[34px] font-extrabold leading-none text-[#10322a] sm:text-[44px]">{money(STORE_CONFIG.bookPrice)}</span>
            <span className="mb-1 rounded-full bg-[#d14343] px-2.5 py-1 text-[12px] font-bold leading-none text-white sm:mb-1.5 sm:text-[13px]">{money(STORE_CONFIG.originalPrice - STORE_CONFIG.bookPrice)} ছাড়</span>
            <span className="pb-1 text-[13px] font-medium text-[#4f635b] sm:pb-1.5 sm:text-[15px]">প্রথম সংস্করণ</span>
          </div>

          <div className="mx-auto mt-5 flex w-full max-w-md flex-col sm:mt-8 gap-3 sm:flex-row lg:mx-0">
            <button onClick={handleFillUpFormClick} className="btn-primary group flex-1">
              এখনই অর্ডার করুন
              <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
            </button>
            <a href="https://drive.google.com/file/d/1wUlCiOLlR9JFlsmRrN2ADoBjhl1cPSNK/view?usp=sharing" target="_blank" rel="noreferrer" className="btn-ghost flex-1">
              <BookOpen className="h-5 w-5 text-[#168568]" /> পড়ে দেখুন
            </a>
          </div>
          <a href="/track-order" className="mt-4 inline-flex items-center gap-2 text-[14px] font-semibold text-[#0f6b53] sm:mt-5 sm:text-[16px] underline-offset-4 hover:underline">
            <PackageCheck className="h-5 w-5" /> আপনার অর্ডার ট্র্যাক করুন
          </a>
        </div>

        <div className="reveal order-1 flex justify-center lg:order-2" style={{ animationDelay: "80ms" }}>
          <div className="relative">
            <div className="absolute left-1/2 top-1/2 -z-10 h-[115%] w-[115%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(72,201,161,.35),transparent_65%)] blur-2xl" />
            <div className="cover-float"><BookCover /></div>
            <div className="absolute -bottom-4 -left-4 hidden rotate-[-4deg] rounded-2xl border border-[#d6e8df] bg-white px-4 py-3 shadow-[0_14px_30px_rgba(16,50,42,.14)] sm:block">
              <p className="text-[13px] font-semibold text-[#4f635b]">ডেলিভারি</p>
              <p className="font-display text-[17px] font-extrabold text-[#10322a]">৪–৭ দিনে</p>
            </div>
            <div className="absolute -right-4 top-8 hidden rotate-[5deg] rounded-2xl bg-[#168568] px-4 py-3 text-white shadow-[0_14px_30px_rgba(22,133,104,.35)] sm:block">
              <p className="text-[13px] font-semibold text-white/85">হার্ডকভার</p>
              <p className="font-display text-[17px] font-extrabold">১৪৯ পৃষ্ঠা</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function TrustStrip() {
  const items = [
    { icon: Truck, title: "সারা বাংলাদেশে ডেলিভারি", text: "আনুমানিক ৪–৭ দিনের মধ্যে" },
    { icon: ShieldCheck, title: "ক্যাশ অন ডেলিভারি", text: "বই হাতে পেয়ে টাকা দিন" },
    { icon: "/images/bkash.png", title: "বিকাশে পেমেন্ট", text: "চাইলে আগেই পরিশোধ করুন" },
    { icon: Zap, title: "দ্রুত নিশ্চিতকরণ", text: "অর্ডার ট্র্যাক করার সুবিধা" },
  ] as const;
  return (
    <section className="border-y border-[#d6e8df] bg-[#f5fbf8]">
      <div className="container grid grid-cols-1 gap-3 py-6 sm:grid-cols-2 sm:gap-x-4 sm:gap-y-6 sm:py-8 lg:grid-cols-4">
        {items.map(({ icon: Icon, title, text }) => (
          <div key={title} className="flex items-center gap-3 text-left">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#168568] sm:h-12 sm:w-12 sm:rounded-2xl shadow-[0_6px_16px_rgba(16,50,42,.08)]">{typeof Icon === "string" ? <img src={Icon} alt="bKash" className="h-5 w-5 object-contain sm:h-6 sm:w-6" /> : <Icon className="h-5 w-5 sm:h-6 sm:w-6" />}</span>
            <span>
              <span className="block font-display text-[15px] font-bold leading-6 text-[#10322a] sm:text-[16px]">{title}</span>
              <span className="block text-[13px] leading-5 text-[#4f635b] sm:text-[14px] sm:leading-6">{text}</span>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

function OrderForm({ onOrder, onDraftChange }: { onOrder: (order: OrderRecord) => void; onDraftChange: (draft: FormState) => void }) {
  const [form, setForm] = useState<FormState>(emptyForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  // A ref blocks a second tap synchronously; state alone updates too late to stop a double order.
  const submittingRef = useRef(false);
  const [copiedBkash, setCopiedBkash] = useState(false);
  const createঅর্ডার = trpc.orders.create.useMutation();

  useEffect(() => { onDraftChange(form); }, [form, onDraftChange]);
  const deliveryCharge = form.location === "dhaka" ? STORE_CONFIG.insideDhakaCharge : STORE_CONFIG.outsideDhakaCharge;
  const subtotal = STORE_CONFIG.bookPrice * form.quantity;
  const total = subtotal + deliveryCharge;

  const MAX_QUANTITY = 50;
  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((current) => ({ ...current, [key]: value }));

  const handleCopyBkash = () => {
    if (STORE_CONFIG.bkashNumber) {
      navigator.clipboard.writeText(STORE_CONFIG.bkashNumber);
      setCopiedBkash(true);
      toast.success("বিকাশ নম্বর কপি হয়েছে।");
      setTimeout(() => setCopiedBkash(false), 2000);
    }
  };

  function validate() {
    const next: Record<string, string> = {};
    if (!form.fullName.trim()) next.fullName = "আপনার পুরো নাম লিখুন।";
    if (!/^(?:\+?8801|01|1)[3-9]\d{8}$/.test(form.phone.replace(/[\s-]/g, ""))) next.phone = "সঠিক বাংলাদেশি মোবাইল নম্বর লিখুন।";
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = "সঠিক ইমেইল ঠিকানা লিখুন।";
    if (!form.address.trim()) next.address = "ডেলিভারির ঠিকানা লিখুন।";
    if (form.payment === "bkash" && !form.bkashNumber.trim()) next.bkashNumber = "যে বিকাশ নম্বর থেকে টাকা পাঠিয়েছেন, সেটি লিখুন।";
    if (form.payment === "bkash" && !form.transactionId.trim()) next.transactionId = "বিকাশের ট্রানজ্যাকশন আইডি লিখুন।";
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submittingRef.current) return;
    if (!validate()) {
      toast.error("কিছু তথ্য ঠিক করে দিন।", { description: "অর্ডার দেওয়ার আগে চিহ্নিত ঘরগুলো দেখে নিন।" });
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const created = await createঅর্ডার.mutateAsync({
        fullName: form.fullName.trim(),
        phone: form.phone.replace(/[\s-]/g, ""),
        email: form.email.trim() || undefined,
        address: form.address.trim(),
        location: form.location,
        quantity: Number(form.quantity),
        note: form.note.trim() || undefined,
        payment: form.payment,
        bkashNumber: form.payment === "bkash" ? (form.bkashNumber.trim() || undefined) : undefined,
        transactionId: form.payment === "bkash" ? (form.transactionId.trim() || undefined) : undefined,
      });

      // eventID = order ID, the same event_id the server sends to the Conversions API,
      // so Meta deduplicates the browser and server copies of this Purchase.
      trackMetaEvent(
        "Purchase",
        {
          ...metaProductParams(),
          value: created.total,
          num_items: created.quantity,
          contents: [{ id: META_CONTENT_ID, quantity: created.quantity, item_price: created.bookPrice }],
        },
        String(created.orderId)
      );

      const order: OrderRecord = {
        ...form,
        orderId: created.orderId,
        bookPrice: created.bookPrice,
        deliveryCharge: created.deliveryCharge,
        total: created.total,
        paymentStatus: created.paymentStatus,
        orderStatus: created.status,
        orderDate: formatBangladeshDate(created.createdAt),
        lastUpdated: "Just now",
      };
      sessionStorage.setItem("curio-order-success", JSON.stringify({ orderId: created.orderId, fullName: created.fullName, phone: created.phone }));
      onOrder(order);
      window.setTimeout(() => scrollToSection("order"), 50);
    } catch {
      toast.error("আপনার অর্ডারটি সম্পন্ন করা যায়নি।", { description: "ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।" });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const inputClass = "w-full bg-transparent px-3.5 py-3 text-[16px] text-[#10322a] sm:px-4 sm:py-3.5 placeholder:text-[#6d8078] focus:outline-none";
  const optionClass = (active: boolean) => `flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3.5 transition sm:p-4 ${active ? "border-[#168568] bg-[#ecf8f2]" : "border-[#e0eee7] bg-white hover:border-[#b9dccb]"}`;

  return (
    <form lang="bn" onSubmit={submit} onFocusCapture={trackInitiateCheckout} className="order-bangla card p-4 sm:p-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 sm:mb-7 sm:items-start sm:gap-3">
        <div>
          <p className="text-[13px] font-semibold text-[#168568] sm:text-[15px]">আপনার তথ্য</p>
          <h3 className="mt-0.5 font-display text-[22px] font-extrabold text-[#10322a] sm:mt-1 sm:text-[30px]">বইটি অর্ডার করুন</h3>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ecf8f2] px-3 py-1 text-[13px] font-semibold sm:px-3.5 sm:py-1.5 sm:text-[14px] text-[#0f6b53]"><ShieldCheck className="h-4 w-4" /> নিরাপদ অর্ডার</span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">
        <div className="sm:col-span-2"><FieldLabel>আপনার নাম</FieldLabel><div className="field-shell rounded-xl"><input value={form.fullName} onChange={(e) => update("fullName", e.target.value)} placeholder="নাম লিখুন" className={inputClass} aria-invalid={!!errors.fullName} /></div><ErrorText message={errors.fullName} /></div>
        <div><FieldLabel>মোবাইল নম্বর</FieldLabel><div className="field-shell flex items-center rounded-xl pl-4"><span className="border-r border-[#d6e8df] pr-2.5 text-[15px] font-semibold text-[#3d544b] sm:pr-3 sm:text-[16px]">+880</span><input type="tel" inputMode="tel" value={form.phone} onChange={(e) => update("phone", e.target.value)} placeholder="1XXXXXXXXX" className={inputClass} aria-invalid={!!errors.phone} /></div><ErrorText message={errors.phone} /></div>
        <div><FieldLabel optional>ইমেইল ঠিকানা</FieldLabel><div className="field-shell rounded-xl"><input type="email" value={form.email} onChange={(e) => update("email", e.target.value)} placeholder="you@example.com" className={inputClass} aria-invalid={!!errors.email} /></div><ErrorText message={errors.email} /></div>
        <div className="sm:col-span-2"><FieldLabel>সম্পূর্ণ ঠিকানা</FieldLabel><div className="field-shell rounded-xl"><textarea value={form.address} onChange={(e) => update("address", e.target.value)} placeholder="বাসা/বাড়ি, রোড, এলাকা ও শহরের নাম" rows={3} className={`${inputClass} resize-none leading-7`} aria-invalid={!!errors.address} /></div><ErrorText message={errors.address} /></div>
      </div>

      <div className="mt-6 border-t border-[#e6f1ec] pt-5 sm:mt-8 sm:pt-7">
        <FieldLabel>ডেলিভারির এলাকা</FieldLabel>
        <div className="grid gap-3 sm:grid-cols-2">
          {(["dhaka", "outside"] as DeliveryLocation[]).map((location) => (
            <label key={location} className={optionClass(form.location === location)}>
              <input type="radio" name="location" checked={form.location === location} onChange={() => update("location", location)} className="mt-1.5 h-4 w-4 accent-[#168568]" />
              <span className="flex-1">
                <span className="block text-[16px] font-bold text-[#10322a] sm:text-[17px]">{location === "dhaka" ? "ঢাকার ভেতরে" : "ঢাকার বাইরে"}</span>
                <span className="mt-0.5 block text-[14px] text-[#4f635b] sm:text-[15px]">ডেলিভারি খরচ {money(location === "dhaka" ? STORE_CONFIG.insideDhakaCharge : STORE_CONFIG.outsideDhakaCharge)}</span>
              </span>
              {form.location === location && <CheckCircle2 className="h-5 w-5 text-[#168568]" />}
            </label>
          ))}
        </div>
      </div>

      <div className="mt-6 grid gap-5 border-t border-[#e6f1ec] pt-5 sm:mt-8 sm:gap-6 sm:pt-7 sm:grid-cols-[auto_1fr]">
        <div>
          <FieldLabel>কপির সংখ্যা</FieldLabel>
          <div className="inline-flex items-center rounded-xl border-2 border-[#e0eee7] bg-white">
            <button type="button" onClick={() => update("quantity", Math.max(1, form.quantity - 1))} className="flex h-11 w-11 items-center justify-center text-[#3d544b] sm:h-12 sm:w-12 transition hover:text-[#168568]" aria-label="কপির সংখ্যা কমান"><Minus className="h-5 w-5" /></button>
            <span className="w-10 text-center font-display text-[20px] font-extrabold text-[#10322a]">{form.quantity}</span>
            <button type="button" onClick={() => update("quantity", Math.min(MAX_QUANTITY, form.quantity + 1))} disabled={form.quantity >= MAX_QUANTITY} className="flex h-11 w-11 items-center justify-center text-[#3d544b] sm:h-12 sm:w-12 transition hover:text-[#168568]" aria-label="কপির সংখ্যা বাড়ান"><Plus className="h-5 w-5" /></button>
          </div>
        </div>
        <div><FieldLabel optional>বিশেষ নির্দেশনা</FieldLabel><div className="field-shell rounded-xl"><input value={form.note} onChange={(e) => update("note", e.target.value)} placeholder="ডেলিভারি সংক্রান্ত কিছু জানাতে চান?" className={inputClass} /></div></div>
      </div>

      <div className="mt-6 border-t border-[#e6f1ec] pt-5 sm:mt-8 sm:pt-7">
        <FieldLabel>পেমেন্টের পদ্ধতি</FieldLabel>
        <div className="grid gap-3 sm:grid-cols-2">
          {(["cod", "bkash"] as PaymentMethod[]).map((method) => (
            <label key={method} className={optionClass(form.payment === method)}>
              <input type="radio" name="payment" checked={form.payment === method} onChange={() => update("payment", method)} className="mt-1.5 h-4 w-4 accent-[#168568]" />
              <span className="flex-1">
                <span className="flex items-center gap-2 text-[16px] font-bold text-[#10322a] sm:text-[17px]">
                  {method === "cod" ? <Truck className="h-5 w-5 text-[#168568]" /> : <img src="/images/bkash.png" alt="bKash" className="h-5 w-5 object-contain" />}
                  {method === "cod" ? "ক্যাশ অন ডেলিভারি" : "বিকাশ"}
                </span>
                <span className="mt-1 block text-[14px] leading-6 text-[#4f635b] sm:text-[15px]">
                  {method === "cod" ? "বই হাতে পেয়ে টাকা দিন।" : "সেন্ড মানি করে ট্রানজ্যাকশন আইডি দিন।"}
                </span>
              </span>
              {form.payment === method && <CheckCircle2 className="h-5 w-5 text-[#168568]" />}
            </label>
          ))}
        </div>

        {form.payment === "bkash" && (
          <div className="mt-4 grid gap-4 rounded-2xl border border-[#e2136e]/20 bg-[#fdf3f8] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-4 shadow-[0_4px_14px_rgba(226,19,110,.08)]">
              <div>
                <p className="text-[14px] font-semibold text-[#4f635b]">এই নম্বরে সেন্ড মানি করুন</p>
                <p className="mt-0.5 font-mono text-[19px] font-extrabold sm:text-[22px] tracking-wide text-[#10322a]">{STORE_CONFIG.bkashNumber}</p>
              </div>
              <button type="button" onClick={handleCopyBkash} className="inline-flex items-center gap-1.5 rounded-full bg-[#e2136e] px-3.5 py-2 text-[14px] font-bold sm:px-4 sm:py-2.5 sm:text-[15px] text-white transition hover:bg-[#c40f5f] active:scale-95">
                {copiedBkash ? <><Check className="h-4 w-4" strokeWidth={3} /> কপি হয়েছে</> : <><Copy className="h-4 w-4" /> নম্বর কপি করুন</>}
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel>যে বিকাশ নম্বর থেকে পাঠিয়েছেন</FieldLabel>
                <div className="field-shell rounded-xl"><input type="tel" inputMode="tel" value={form.bkashNumber} onChange={(e) => update("bkashNumber", e.target.value)} placeholder="01XXXXXXXXX" className={inputClass} aria-invalid={!!errors.bkashNumber} /></div>
                <ErrorText message={errors.bkashNumber} />
              </div>
              <div>
                <FieldLabel>ট্রানজ্যাকশন আইডি</FieldLabel>
                <div className="field-shell rounded-xl"><input value={form.transactionId} onChange={(e) => update("transactionId", e.target.value)} placeholder="যেমন: 8N7A6B5C4D" className={inputClass} aria-invalid={!!errors.transactionId} /></div>
                <ErrorText message={errors.transactionId} />
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="mt-6 border-t border-[#e6f1ec] pt-5 sm:mt-8 sm:pt-7">
        <button type="submit" disabled={submitting} className="btn-primary group w-full whitespace-nowrap !py-3.5 !text-[16px] sm:!py-4 sm:!text-[18px] disabled:cursor-wait disabled:opacity-70">
          {submitting ? "অর্ডার দেওয়া হচ্ছে…" : `অর্ডার নিশ্চিত করুন · ${money(total)}`}
          {!submitting && <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />}
        </button>
        <p className="mt-3 flex items-start justify-center gap-2 text-left text-[13px] leading-5 text-[#4f635b] sm:mt-4 sm:items-center sm:text-[14px] sm:leading-6"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 sm:mt-0 text-[#168568]" /> আপনার তথ্য শুধু ডেলিভারির কাজে ব্যবহার করা হবে।</p>
      </div>
    </form>
  );
}

function OrderSummary({ order, draft }: { order: OrderRecord | null; draft: FormState }) {
  const quantity = order?.quantity ?? draft.quantity;
  const location = order?.location ?? draft.location;
  const payment = order?.payment ?? draft.payment;
  const delivery = order?.deliveryCharge ?? (location === "dhaka" ? STORE_CONFIG.insideDhakaCharge : STORE_CONFIG.outsideDhakaCharge);
  const subtotal = order?.bookPrice ? order.bookPrice * quantity : STORE_CONFIG.bookPrice * quantity;
  const total = order?.total ?? subtotal + delivery;
  const row = "flex items-center justify-between text-[15px] sm:text-[16px]";
  return (
    <aside lang="bn" className="order-bangla card h-fit overflow-hidden lg:sticky lg:top-24">
      <div className="flex items-center justify-between border-b border-[#e6f1ec] bg-[#f5fbf8] px-4 py-3.5 sm:px-7 sm:py-4">
        <h3 className="font-display text-[18px] font-extrabold text-[#10322a] sm:text-[20px]">অর্ডারের সারাংশ</h3>
        <PackageCheck className="h-6 w-6 text-[#168568]" />
      </div>
      <div className="space-y-5 p-4 sm:space-y-6 sm:p-7">
        <div className="flex gap-4">
          <BookCover small />
          <div className="min-w-0">
            <p className="font-display text-[17px] font-extrabold text-[#10322a] sm:text-[19px]">{STORE_CONFIG.bookName}</p>
            <p className="mt-1 text-[14px] leading-6 text-[#4f635b] sm:text-[15px]">প্রথম সংস্করণ · হার্ডকভার<br />১৪৯ পৃষ্ঠা</p>
            <p className="mt-2 flex items-baseline gap-2 font-display">
              <del className="text-[15px] font-bold text-[#8a9a93] decoration-[#d14343] decoration-2">{money(STORE_CONFIG.originalPrice)}</del>
              <span className="text-[18px] font-extrabold text-[#168568]">{money(STORE_CONFIG.bookPrice)}</span>
            </p>
          </div>
        </div>
        <div className="space-y-3 border-t border-dashed border-[#d6e8df] pt-5">
          <div className={row}><span className="text-[#4f635b]">কপির সংখ্যা</span><span className="font-semibold text-[#10322a]">× {quantity.toLocaleString("bn-BD")}</span></div>
          <div className={row}><span className="text-[#4f635b]">বইয়ের দাম</span><span className="font-semibold text-[#10322a]">{money(subtotal)}</span></div>
          <div className={row}><span className="text-[#4f635b]">ডেলিভারি ({location === "dhaka" ? "ঢাকা" : "ঢাকার বাইরে"})</span><span className="font-semibold text-[#10322a]">{money(delivery)}</span></div>
        </div>
        <div className="rounded-xl bg-[#10322a] p-4 text-white sm:p-5">
          <div className="flex items-end justify-between">
            <span className="text-[16px] font-semibold text-white/85">সর্বমোট</span>
            <span className="font-display text-[28px] font-extrabold leading-none sm:text-[34px]">{money(total)}</span>
          </div>
          <p className="mt-2 text-right text-[14px] text-[#9ee6cb]">{payment === "bkash" ? "বিকাশে পেমেন্ট" : "ক্যাশ অন ডেলিভারি"}</p>
        </div>
        <div className="flex gap-3 rounded-xl bg-[#f5fbf8] p-3.5 text-[14px] leading-6 text-[#3d544b] sm:p-4 sm:text-[15px]"><CircleHelp className="mt-0.5 h-5 w-5 shrink-0 text-[#168568]" /> প্রতিটি অর্ডারেই ডেলিভারি ট্র্যাক করার সুবিধা আছে।</div>
      </div>
    </aside>
  );
}

function Confirmation({ order }: { order: OrderRecord }) {
  const stat = (label: string, value: string, accent = false) => (
    <div className="rounded-xl bg-[#f5fbf8] p-4">
      <p className="text-[14px] font-medium text-[#4f635b]">{label}</p>
      <p className={`mt-1 font-display text-[18px] font-extrabold ${accent ? "text-[#168568]" : "text-[#10322a]"}`}>{value}</p>
    </div>
  );
  return (
    <div className="card relative overflow-hidden p-6 sm:p-10">
      <div className="absolute -right-20 -top-20 h-56 w-56 rounded-full bg-[#48c9a1]/20 blur-3xl" />
      <div className="relative max-w-xl">
        <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-[#ecf8f2]"><CheckCircle2 className="h-9 w-9 text-[#168568]" /></div>
        <p className="text-[16px] font-semibold text-[#168568]">অর্ডার গ্রহণ করা হয়েছে</p>
        <h3 className="mt-2 font-display text-[30px] font-extrabold leading-[1.25] text-[#10322a] sm:text-[40px]">আপনার বইটি শীঘ্রই পৌঁছে যাবে।</h3>
        <p className="mt-4 max-w-md text-[17px] leading-8 text-[#3d544b]">ধন্যবাদ, {order.fullName.split(" ")[0]}। অর্ডার নিশ্চিত করে আমরা {order.email || "আপনার মোবাইল নম্বরে"} ডেলিভারির খবর জানাব।</p>
        <div className="mt-7 grid gap-3 sm:grid-cols-3">
          {stat("অর্ডার নম্বর", `#${order.orderId}`, true)}
          {stat("সর্বমোট", money(order.total))}
          {stat("ডেলিভারি", order.location === "dhaka" ? "ঢাকার ভেতরে" : "ঢাকার বাইরে")}
        </div>
        <a href="/track-order" className="btn-ghost mt-7">অর্ডারের অবস্থা দেখুন <ArrowRight className="h-5 w-5" /></a>
      </div>
    </div>
  );
}

function About() {
  return (
    <section id="about" className="scroll-mt-20 py-12 sm:py-28">
      <div className="container">
        <SectionIntro center label="আমাদের সম্পর্কে" title="বাংলাদেশের অগ্রগতির স্বার্থে" কপি="প্রতিদিনের জীবনকে আরও সহজ করতেই আমাদের এই উদ্যোগ।" />
        <div className="mx-auto mt-7 grid max-w-5xl gap-4 sm:mt-12 sm:gap-6 md:grid-cols-2">
          {STORE_CONFIG.authors.map((author) => (
            <article key={author.name} className="card group p-5 transition duration-300 hover:-translate-y-1 hover:shadow-[0_24px_50px_-12px_rgba(16,50,42,.2)] sm:p-8">
              <div className="flex items-center gap-4 sm:gap-5">
                <div className="h-16 w-16 shrink-0 sm:h-20 sm:w-20 overflow-hidden rounded-full ring-4 ring-[#ecf8f2]">
                  <img src={author.portraitSrc} alt={`Portrait of ${author.name}`} className="h-full w-full object-cover object-center" />
                </div>
                <div>
                  <h3 className="font-display text-[19px] font-extrabold leading-tight text-[#10322a] sm:text-[22px]">{author.name}</h3>
                  <span className="mt-1.5 inline-block rounded-full bg-[#ecf8f2] px-3 py-0.5 text-[13px] sm:py-1 sm:text-[14px] font-semibold text-[#0f6b53]">{author.role}</span>
                </div>
              </div>
              <p className="mt-4 text-[15px] leading-7 text-[#3d544b] sm:mt-6 sm:text-[16px] sm:leading-8">{author.bio}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Footer() {
  const link = "w-fit text-[15px] sm:text-[16px] text-[#c9e6da] transition hover:text-white";
  return (
    <footer className="bg-[#0d2a23] pb-24 pt-10 text-white sm:pb-8 sm:pt-14">
      <div className="container">
        <div className="grid gap-8 md:grid-cols-[1.3fr_.8fr_1fr] md:gap-14">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white shadow-[0_4px_14px_rgba(0,0,0,.25)]">
                <img src={STORE_CONFIG.logoSrc} alt="" className="h-7 w-7 object-contain" />
              </span>
              <span className="font-display text-[28px] font-extrabold tracking-[-.04em]">Curio</span>
            </div>
            <p className="mt-4 max-w-xs text-[16px] leading-7 text-[#c9e6da]">Grow Smarter, Live Better.</p>
          </div>
          <div>
            <p className="mb-4 font-display text-[17px] font-bold text-white">ঘুরে দেখুন</p>
            <div className="grid gap-3">
              <button className={link} onClick={goToOrder}>অর্ডার করুন</button>
              <a className={link} href="/track-order">অর্ডার ট্র্যাক করুন</a>
              <button className={link} onClick={() => scrollToSection("about")}>আমাদের সম্পর্কে</button>
            </div>
          </div>
          <div>
            <p className="mb-4 font-display text-[17px] font-bold text-white">যোগাযোগ করুন</p>
            <div className="space-y-3">
              <a className={`${link} flex items-center gap-2.5`} href={`https://wa.me/${STORE_CONFIG.whatsAppNumber}`} target="_blank" rel="noreferrer" aria-label="Chat with Curio on WhatsApp">
                <img src="/images/whatsapp.png" alt="WhatsApp" className="h-5 w-5 shrink-0 object-contain" />
                {STORE_CONFIG.contactNumber}
              </a>
              <a className={`${link} flex items-center gap-2.5 break-all`} href={`mailto:${STORE_CONFIG.email}`}>
                <Mail className="h-5 w-5 shrink-0 text-[#48c9a1]" />
                {STORE_CONFIG.email}
              </a>
              <div className="flex gap-3 pt-2">
                <a href={STORE_CONFIG.socialLinks.instagram} target="_blank" rel="noreferrer" aria-label="Instagram" className="rounded-full bg-white/10 p-2.5 transition hover:bg-[#168568]"><Instagram className="h-5 w-5" /></a>
                <a href={STORE_CONFIG.socialLinks.facebook} target="_blank" rel="noreferrer" aria-label="Facebook" className="rounded-full bg-white/10 p-2.5 transition hover:bg-[#168568]"><Facebook className="h-5 w-5" /></a>
              </div>
            </div>
          </div>
        </div>
        <div className="mt-10 flex flex-col gap-1 border-t border-white/10 pt-5 text-[13px] sm:mt-12 sm:gap-2 sm:pt-6 sm:text-[14px] text-[#9fbfb2] sm:flex-row sm:items-center sm:justify-between">
          <span>© 2026 Curio All Rights Reserved</span>
          <span>Developed by Shahnewaz</span>
        </div>
      </div>
    </footer>
  );
}

export default function Home() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [lastOrder, setLastঅর্ডার] = useState<OrderRecord | null>(null);
  const [draftForm, setDraftForm] = useState<FormState>(emptyForm);
  const [showStickyOrder, setShowStickyOrder] = useState(false);

  useEffect(() => {
    const targets = ["top", "order"].map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
    if (!targets.length || typeof IntersectionObserver === "undefined") return;
    const visible = new Map<Element, boolean>();
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => visible.set(entry.target, entry.isIntersecting));
      setShowStickyOrder(!Array.from(visible.values()).some(Boolean));
    }, { threshold: 0.05 });
    targets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    trackMetaEvent("ViewContent", metaProductParams());
  }, []);

  return (
    <div lang="bn" className="min-h-screen overflow-x-hidden bg-white text-[#10322a]">
      <Header menuOpen={menuOpen} setMenuOpen={setMenuOpen} />
      <main>
        <Hero />
        <TrustStrip />
        <section id="order" lang="bn" className="scroll-mt-20 py-12 sm:py-28">
          <div className="container">
            <SectionIntro label="বইটি অর্ডার করুন" title="সারা বাংলাদেশে নিশ্চিত ডেলিভারি।" কপি={`প্রথম সংস্করণে বিশেষ ছাড়: ${money(STORE_CONFIG.originalPrice)} এর বদলে মাত্র ${money(STORE_CONFIG.bookPrice)}।অর্ডারের পর আনুমানিক ৪–৭ দিনের মধ্যে বই পৌঁছে যাবে।`} />
            <div className="mt-7 grid items-start gap-5 sm:mt-12 sm:gap-6 lg:grid-cols-[1.25fr_.75fr] lg:gap-8">
              {lastOrder ? <Confirmation order={lastOrder} /> : <OrderForm onOrder={setLastঅর্ডার} onDraftChange={setDraftForm} />}
              <OrderSummary order={lastOrder} draft={draftForm} />
            </div>
          </div>
        </section>
        <About />
      </main>
      <Footer />
      {!lastOrder && (
        <div aria-hidden={!showStickyOrder} className={`fixed inset-x-0 bottom-0 z-40 border-t border-[#d6e8df] bg-white/95 px-4 pt-2.5 pb-[max(.625rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(16,50,42,.08)] backdrop-blur transition-transform duration-300 sm:hidden ${showStickyOrder ? "translate-y-0" : "pointer-events-none translate-y-full"}`}>
          <button tabIndex={showStickyOrder ? 0 : -1} onClick={goToOrder} className="btn-primary w-full">
            অর্ডার করুন · {money(STORE_CONFIG.bookPrice)} <ArrowRight className="h-5 w-5" />
          </button>
        </div>
      )}
    </div>
  );
}
