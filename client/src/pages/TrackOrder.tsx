import { CheckCircle2, CircleHelp, Hash, PackageCheck, Phone, Search } from "lucide-react";
import { FormEvent, useState } from "react";
import BrandBar from "@/components/BrandBar";
import { trpc } from "@/lib/trpc";
import { formatBangladeshDateTime } from "@/lib/time";

type SuccessData = { orderId: string; phone: string };

function bn(value: number) {
  return value.toLocaleString("bn-BD");
}

function normalizeOrderId(orderId: string) {
  return orderId.trim().replace(/^#/, "").replace(/\s+/g, "").toUpperCase();
}

function getInitialTrackingData(): SuccessData | null {
  // 1. Check URL query parameters (e.g., from email links)
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const urlঅর্ডারId = params.get("orderId");
    const urlPhone = params.get("phone");
    if (urlঅর্ডারId && urlPhone) {
      return { orderId: normalizeOrderId(urlঅর্ডারId), phone: urlPhone.replace(/[\s-]/g, "") };
    }
  }

  // 2. Fall back to local session storage from order creation
  try {
    const raw = sessionStorage.getItem("curio-order-success");
    return raw ? (JSON.parse(raw) as SuccessData) : null;
  } catch {
    return null;
  }
}

export default function TrackOrder() {
  // Read the URL / session storage once, not on every render.
  const [initialData] = useState(getInitialTrackingData);
  const [orderId, setঅর্ডারId] = useState(initialData?.orderId ?? "");
  const [phone, setPhone] = useState(initialData?.phone ?? "");
  const [search, setSearch] = useState<{ orderId: string; phone: string } | null>(
    initialData ? { orderId: initialData.orderId, phone: initialData.phone } : null
  );

  const tracking = trpc.orders.track.useQuery(search ?? { orderId: "", phone: "" }, { enabled: Boolean(search), retry: 1, staleTime: 30_000 });

  function submit(event: FormEvent) {
    event.preventDefault();
    const next = { orderId: normalizeOrderId(orderId), phone: phone.replace(/[\s-]/g, "") };
    // Re-submitting the same details should refresh the status instead of doing nothing.
    if (search && search.orderId === next.orderId && search.phone === next.phone) void tracking.refetch();
    else setSearch(next);
  }

  const order = tracking.data;
  const cancelled = order?.status === "cancelled";
  const fieldShell = "field-shell flex items-center gap-2.5 rounded-xl px-3.5 sm:px-4";
  const fieldInput = "w-full bg-transparent py-3 text-[16px] text-[#10322a] placeholder:text-[#6d8078] focus:outline-none sm:py-3.5";

  const facts = order ? [
    { label: "সর্বমোট", value: `৳${bn(order.total)}`, note: `${bn(order.quantity)} কপি`, accent: true },
    { label: "নিশ্চিতকরণ", value: cancelled ? "বাতিল করা হয়েছে" : order.status === "confirmation_pending" ? "ফোনে নিশ্চিত করা বাকি" : "নিশ্চিত" },
    { label: "ডেলিভারি", value: order.deliveryLocation === "dhaka" ? "ঢাকার ভেতরে" : "ঢাকার বাইরে" },
    { label: "পেমেন্ট", value: order.paymentStatus },
  ] : [];

  return (
    <div lang="bn" className="bangla-page min-h-screen bg-white text-[#10322a]">
      <BrandBar />
      <main className="hero-bg px-4 py-8 sm:py-16">
        <div className="mx-auto max-w-3xl">
          <section className="card p-5 sm:p-10">
            <span className="eyebrow">অর্ডার ট্র্যাক</span>
            <h1 className="mt-3 font-display !text-[26px] font-extrabold !leading-[1.3] sm:!text-[38px]">আপনার অর্ডারটি এখন কোথায়?</h1>
            <p className="mt-2 max-w-xl text-[15px] leading-7 text-[#3d544b] sm:text-[16px]">অর্ডার নম্বর এবং অর্ডারের সময় দেওয়া মোবাইল নম্বর লিখুন।</p>

            <form onSubmit={submit} className="mt-6 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
              <label className={fieldShell}>
                <Hash className="h-4 w-4 shrink-0 text-[#168568]" />
                <span className="sr-only">অর্ডার নম্বর</span>
                <input value={orderId} onChange={event => setঅর্ডারId(event.target.value)} required placeholder="অর্ডার নম্বর" autoComplete="off" className={fieldInput} />
              </label>
              <label className={fieldShell}>
                <Phone className="h-4 w-4 shrink-0 text-[#168568]" />
                <span className="sr-only">মোবাইল নম্বর</span>
                <input value={phone} onChange={event => setPhone(event.target.value)} required type="tel" inputMode="tel" placeholder="মোবাইল নম্বর" autoComplete="tel" className={fieldInput} />
              </label>
              <button type="submit" disabled={tracking.isFetching} className="btn-primary !rounded-xl disabled:opacity-70"><Search className="h-5 w-5" /> খুঁজুন</button>
            </form>

            {tracking.isFetching && (
              <p className="mt-5 flex items-center gap-2.5 text-[15px] text-[#3d544b]"><span className="h-5 w-5 animate-spin rounded-full border-[3px] border-[#168568]/25 border-t-[#168568]" /> অর্ডারের তথ্য খোঁজা হচ্ছে…</p>
            )}
            {tracking.error && !tracking.isFetching && (
              <div className="mt-5 flex items-start gap-3 rounded-xl border border-[#e3a29b] bg-[#fdecea] p-4 text-[15px] leading-6 text-[#8a2a21]"><CircleHelp className="mt-0.5 h-5 w-5 shrink-0" /> সাময়িক সমস্যার কারণে অর্ডারের তথ্য দেখানো যাচ্ছে না। একটু পরে আবার চেষ্টা করুন।</div>
            )}
            {search && !tracking.isFetching && !tracking.error && !order && (
              <div className="mt-5 flex items-start gap-3 rounded-xl border border-[#e7a748]/40 bg-[#fdf6e7] p-4 text-[15px] leading-6 text-[#6b4a0e]"><CircleHelp className="mt-0.5 h-5 w-5 shrink-0" /> এই তথ্য দিয়ে কোনো অর্ডার পাওয়া যায়নি। অর্ডার নম্বর ও মোবাইল নম্বর যাচাই করে আবার চেষ্টা করুন।</div>
            )}

            {order && (
              <div className="mt-7 border-t border-[#e6f1ec] pt-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[14px] font-medium text-[#4f635b]">আপনার অর্ডার</p>
                    <h2 className="mt-0.5 font-display text-[24px] font-extrabold text-[#10322a]">#{order.orderId}</h2>
                  </div>
                  <span className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[14px] font-bold ${cancelled ? "bg-[#fdecea] text-[#b9382d]" : "bg-[#ecf8f2] text-[#0f6b53]"}`}>
                    <span className={`h-2 w-2 rounded-full ${cancelled ? "bg-[#b9382d]" : "bg-[#168568]"}`} />
                    {order.statusLabel}
                  </span>
                </div>
                <p className="mt-2 text-[14px] leading-6 text-[#4f635b]">অর্ডার করা হয়েছে {formatBangladeshDateTime(order.createdAt)} · সর্বশেষ আপডেট {formatBangladeshDateTime(order.updatedAt)}</p>

                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {facts.map(fact => (
                    <div key={fact.label} className="rounded-xl bg-[#f5fbf8] p-3.5 sm:p-4">
                      <p className="text-[13px] font-medium text-[#4f635b]">{fact.label}</p>
                      <p className={`mt-1 font-display text-[16px] font-extrabold leading-snug ${fact.accent ? "text-[#168568]" : "text-[#10322a]"}`}>{fact.value}</p>
                      {fact.note && <p className="text-[13px] text-[#4f635b]">{fact.note}</p>}
                    </div>
                  ))}
                </div>

                {cancelled ? (
                  <div className="mt-5 flex items-start gap-3 rounded-xl border border-[#e3a29b] bg-[#fdecea] p-4 text-[15px] leading-6 text-[#8a2a21]">
                    <CircleHelp className="mt-0.5 h-5 w-5 shrink-0" />
                    <p>অর্ডারটি বাতিল করা হয়েছে। সহায়তার প্রয়োজন হলে আমাদের সঙ্গে যোগাযোগ করুন।</p>
                  </div>
                ) : (
                  <div className="mt-5 flex items-start gap-3 rounded-xl bg-[#f5fbf8] p-4 text-[15px] leading-7 text-[#3d544b]">
                    <PackageCheck className="mt-1 h-5 w-5 shrink-0 text-[#168568]" />
                    <p>অর্ডার নিশ্চিত করতে আমরা <span className="font-semibold text-[#10322a]">{order.phone}</span> নম্বরে ফোন করব। নিশ্চিত হলে এখানে অর্ডারের সর্বশেষ অবস্থা দেখতে পাবেন।</p>
                  </div>
                )}

                <p className={`mt-5 flex items-center gap-2 text-[15px] font-bold ${cancelled ? "text-[#b9382d]" : "text-[#168568]"}`}>
                  <CheckCircle2 className="h-5 w-5" /> {cancelled ? "অর্ডার বাতিল হয়েছে" : "অর্ডার গ্রহণ করা হয়েছে"}
                </p>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
