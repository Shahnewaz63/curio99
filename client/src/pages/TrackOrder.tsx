import { ArrowLeft, Check, CircleHelp, PackageCheck, Search } from "lucide-react";
import { FormEvent, useState } from "react";
import { trpc } from "@/lib/trpc";
import { formatBangladeshDateTime } from "@/lib/time";

type SuccessData = { orderId: string; phone: string };

function getInitialTrackingData(): SuccessData | null {
  // 1. Check URL query parameters (e.g., from email links)
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const urlঅর্ডারId = params.get("orderId");
    const urlPhone = params.get("phone");
    if (urlঅর্ডারId && urlPhone) {
      return { orderId: urlঅর্ডারId.trim(), phone: urlPhone.replace(/[\s-]/g, "") };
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
  const initialData = getInitialTrackingData();
  const [orderId, setঅর্ডারId] = useState(initialData?.orderId ?? "");
  const [phone, setPhone] = useState(initialData?.phone ?? "");
  const [search, setSearch] = useState<{ orderId: string; phone: string } | null>(
    initialData ? { orderId: initialData.orderId, phone: initialData.phone } : null
  );

  const tracking = trpc.orders.track.useQuery(search!, { enabled: Boolean(search) });

  function submit(event: FormEvent) {
    event.preventDefault();
    setSearch({ orderId: orderId.trim(), phone: phone.replace(/[\s-]/g, "") });
  }

  const order = tracking.data;

  return (
    <main lang="bn" className="bangla-page min-h-screen bg-[#ffffff] px-5 py-10 text-[#183b32] sm:px-8 sm:py-16">
      <div className="mx-auto max-w-3xl">
        <a href="/" className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.14em] text-[#52675f] transition hover:text-[#168568]">
          <ArrowLeft className="h-4 w-4" /> হোমপেজে ফিরুন
        </a>
        <section className="mt-10 border border-[#dcebe4] bg-[#f4faf7] p-7 shadow-[0_24px_80px_rgba(31,86,66,.1)] sm:p-12">
          <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#168568]">অর্ডার খোঁজা</p>
          <h1 className="mt-4 font-display text-4xl font-extrabold tracking-[-.06em] sm:text-6xl">অর্ডারটি এখন কোথায় দেখুন</h1>
          <p className="mt-5 max-w-xl text-[16px] leading-7 text-[#52675f]">অর্ডার নিশ্চিতকরণ ও ডেলিভারির তথ্য দেখতে অর্ডার নম্বর এবং মোবাইল নম্বর লিখুন।</p>
          
          <form onSubmit={submit} className="mt-8 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <label className="flex items-center gap-3 border border-[#dcebe4] bg-[#ffffff]/55 px-4">
              <Search className="h-4 w-4 text-[#168568]" />
              <input value={orderId} onChange={event => setঅর্ডারId(event.target.value)} required placeholder="অর্ডার নম্বর" className="w-full bg-transparent py-4 text-sm text-[#183b32] placeholder:text-[#788b83] focus:outline-none" />
            </label>
            <input value={phone} onChange={event => setPhone(event.target.value)} required placeholder="মোবাইল নম্বর" className="border border-[#dcebe4] bg-[#ffffff]/55 px-4 py-4 text-sm text-[#183b32] placeholder:text-[#788b83] focus:outline-none" />
            <button type="submit" className="bg-[#183b32] px-6 py-4 text-[11px] font-bold uppercase tracking-[.14em] text-[#ffffff] transition hover:bg-[#48c9a1]">অর্ডারের তথ্য দেখুন</button>
          </form>

          {tracking.isFetching && <p className="mt-6 text-sm text-[#52675f]">অর্ডারের তথ্য খোঁজা হচ্ছে…</p>}
          {tracking.error && <div className="mt-6 flex items-center gap-3 border border-[#c84f45]/30 bg-[#c84f45]/[.08] px-4 py-3 text-sm text-[#a83f36]"><CircleHelp className="h-4 w-4 shrink-0" /> সাময়িক সমস্যার কারণে অর্ডারের তথ্য দেখানো যাচ্ছে না। পরে আবার চেষ্টা করুন। </div>}
          {search && !tracking.isFetching && !tracking.error && !order && <div className="mt-6 flex items-center gap-3 border border-[#c84f45]/30 bg-[#c84f45]/[.08] px-4 py-3 text-sm text-[#a83f36]"><CircleHelp className="h-4 w-4 shrink-0" /> এই তথ্য দিয়ে কোনো অর্ডার খুঁজে পাওয়া যায়নি। তথ্য যাচাই করে আবার চেষ্টা করুন।</div>}

          {order && (
            <div className="mt-10 border-t border-[#dcebe4] pt-8">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#62756d]">আপনার অর্ডার</p>
                  <h2 className="mt-2 font-display text-2xl font-extrabold">#{order.orderId}</h2>
                  <p className="mt-2 text-sm text-[#52675f]">
                    অর্ডার করা হয়েছে {formatBangladeshDateTime(order.createdAt)} · সর্বশেষ আপডেট: {formatBangladeshDateTime(order.updatedAt)}
                  </p>
                </div>
                <div className={`inline-flex items-center gap-2 border px-3 py-2 text-xs font-semibold ${order.status === "cancelled" ? "border-[#c84f45]/40 bg-[#c84f45]/[.1] text-[#a83f36]" : "border-[#168568]/35 bg-[#168568]/[.08] text-[#126c54]"}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${order.status === "cancelled" ? "bg-[#c84f45]" : "bg-[#168568]"}`} />
                  {order.statusLabel}
                </div>
              </div>

              {/* অর্ডার Information Grid (Now includes সর্বমোট & Quantity) */}
              <div className="mt-8 grid gap-4 border-y border-[#dcebe4] py-6 sm:grid-cols-4">
                <div>
                  <p className="text-[10px] uppercase tracking-[.13em] text-[#62756d]">সর্বমোট</p>
                  <p className="mt-2 text-base font-bold text-[#168568]">
                    ৳{order.total}{" "}
                    <span className="text-xs font-normal text-[#52675f]">
                      ({order.quantity} {order.quantity > 1 ? "কপি" : "কপি"})
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[.13em] text-[#62756d]">নিশ্চিতকরণ</p>
                  <p className="mt-2 text-sm font-semibold text-[#183b32]">
                    {order.status === "cancelled" ? "বাতিল করা হয়েছে" : order.status === "confirmation_pending" ? "ফোনে নিশ্চিত করা বাকি" : "নিশ্চিত"}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[.13em] text-[#62756d]">ডেলিভারি</p>
                  <p className="mt-2 text-sm font-semibold text-[#183b32]">
                    {order.deliveryLocation === "dhaka" ? "ঢাকার ভেতরে" : "ঢাকার বাইরে"}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[.13em] text-[#62756d]">পেমেন্ট</p>
                  <p className="mt-2 text-sm font-semibold text-[#183b32]">{order.paymentStatus}</p>
                </div>
              </div>

              {order.status === "cancelled" ? (
                <div className="mt-7 flex items-start gap-4 border border-[#c84f45]/30 bg-[#c84f45]/[.08] p-4 text-sm leading-6 text-[#a83f36]">
                  <CircleHelp className="mt-0.5 h-5 w-5 shrink-0" />
                  <p>অর্ডারটি বাতিল করা হয়েছে। সহায়তার প্রয়োজন হলে আমাদের সঙ্গে যোগাযোগ করুন।</p>
                </div>
              ) : (
                <div className="mt-7 flex items-start gap-4 text-sm leading-6 text-[#52675f]">
                  <PackageCheck className="mt-0.5 h-5 shrink-0 text-[#168568]" />
                  <p>অর্ডার নিশ্চিত করতে আমরা এই নম্বরে ফোন করব: <span className="font-semibold text-[#183b32]">{order.phone}</span>। আপনার অর্ডারের পরিমাণ: <span className="font-semibold text-[#183b32]">৳{order.total}</span>। নিশ্চিত হলে এখানে অর্ডারের সর্বশেষ অবস্থা দেখতে পাবেন।</p>
                </div>
              )}

              <div className={`mt-8 flex items-center gap-3 text-[11px] font-bold uppercase tracking-[.13em] ${order.status === "cancelled" ? "text-[#c84f45]" : "text-[#168568]"}`}>
                <Check className="h-4 w-4" /> {order.status === "cancelled" ? "অর্ডার cancelled" : "অর্ডার গ্রহণ করা হয়েছে"}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}