import { ArrowLeft, ArrowRight, CheckCircle2, PhoneCall } from "lucide-react";

/** Nocturne Editorial reminder: use a calm navy confirmation page with one clear block of text and decisive navigation. */

type OrderSuccessData = { orderId: string; fullName: string; phone: string };

function getOrderSuccessData(): OrderSuccessData | null {
  try {
    const raw = sessionStorage.getItem("curio-order-success");
    return raw ? (JSON.parse(raw) as OrderSuccessData) : null;
  } catch {
    return null;
  }
}

export default function OrderSuccess() {
  const order = getOrderSuccessData();

  return (
    <main lang="bn" className="bangla-page min-h-screen bg-[#ffffff] px-5 py-10 text-[#183b32] sm:px-8 sm:py-16">
      <div className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-3xl items-center">
        <section className="w-full border border-[#dcebe4] bg-[#f4faf7] p-7 shadow-[0_24px_80px_rgba(31,86,66,.1)] sm:p-12">
          <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#168568]/45 bg-[#168568]/10"><CheckCircle2 className="h-7 w-7 text-[#168568]" /></div>
          <p className="mt-8 text-[10px] font-bold uppercase tracking-[.18em] text-[#168568]">অর্ডার গ্রহণ করা হয়েছে</p>
          <h1 className="mt-4 max-w-xl font-display text-4xl font-extrabold tracking-[-.06em] sm:text-6xl">ধন্যবাদ! আপনার অর্ডারটি আমরা পেয়েছি।</h1>
          <div className="mt-8 max-w-2xl border-l-2 border-[#48c9a1] pl-5 text-[16px] leading-8 text-[#52675f]"><p>আপনার অর্ডারটি আমরা পেয়েছি{order?.fullName ? `, ${order.fullName}` : ""}। ইমেইলে অর্ডারের সর্বশেষ তথ্য দেখুন। ইনবক্সে না পেলে স্প্যাম ফোল্ডারও দেখুন।</p><p className="mt-4">অর্ডার নিশ্চিত করতে আমাদের প্রতিনিধি আপনাকে ফোন করবেন{order?.phone ? ` at ${order.phone}` : ""}। ডেলিভারির আগে অর্ডারটি ফোনে নিশ্চিত করা হবে।</p></div>
          {order?.orderId && <div className="mt-8 inline-flex items-center gap-3 border border-[#dcebe4] bg-[#f1f8f4] px-4 py-3 text-sm text-[#52675f]"><span className="text-[10px] font-bold uppercase tracking-[.14em] text-[#62756d]">অর্ডার নম্বর</span><span className="font-display font-extrabold text-[#183b32]">#{order.orderId}</span></div>}
          <div className="mt-10 flex flex-col gap-3 sm:flex-row"><a href="/" className="inline-flex items-center justify-center gap-2 border border-[#dcebe4] px-5 py-3.5 text-[11px] font-bold uppercase tracking-[.14em] text-[#183b32] transition hover:border-[#c9ded4] hover:bg-[#eff8f4]"><ArrowLeft className="h-4 w-4" /> হোমপেজে ফিরুন</a><a href="/track-order" className="inline-flex items-center justify-center gap-2 bg-[#48c9a1] px-5 py-3.5 text-[15px] font-bold tracking-normal text-[#123b30] transition hover:bg-[#32ad86]"><PhoneCall className="h-4 w-4" /> অর্ডারের তথ্য দেখুন <ArrowRight className="h-4 w-4" /></a></div>
        </section>
      </div>
    </main>
  );
}
