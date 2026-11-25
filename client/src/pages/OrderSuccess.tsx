import { ArrowLeft, ArrowRight, CheckCircle2, PhoneCall } from "lucide-react";
import BrandBar from "@/components/BrandBar";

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
    <div lang="bn" className="bangla-page min-h-screen bg-white text-[#10322a]">
      <BrandBar />
      <main className="hero-bg px-4 py-8 sm:py-16">
        <section className="card relative mx-auto max-w-2xl overflow-hidden p-5 sm:p-10">
          <div className="absolute -right-20 -top-20 h-56 w-56 rounded-full bg-[#48c9a1]/20 blur-3xl" />
          <div className="relative">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#ecf8f2] sm:h-16 sm:w-16"><CheckCircle2 className="h-8 w-8 text-[#168568] sm:h-9 sm:w-9" /></div>
            <span className="eyebrow mt-5">অর্ডার গ্রহণ করা হয়েছে</span>
            <h1 className="mt-3 font-display !text-[26px] font-extrabold !leading-[1.3] sm:!text-[38px]">ধন্যবাদ! আপনার অর্ডারটি আমরা পেয়েছি।</h1>
            <div className="mt-5 space-y-3 border-l-[3px] border-[#48c9a1] pl-4 text-[15px] leading-7 text-[#3d544b] sm:text-[16px] sm:leading-8">
              <p>আপনার অর্ডারটি আমরা পেয়েছি{order?.fullName ? `, ${order.fullName}` : ""}। ইমেইল দিয়ে থাকলে সেখানে অর্ডারের তথ্য পাবেন — ইনবক্সে না পেলে স্প্যাম ফোল্ডারও দেখুন।</p>
              <p>অর্ডার নিশ্চিত করতে আমাদের প্রতিনিধি আপনাকে ফোন করবেন{order?.phone ? ` (${order.phone})` : ""}। ডেলিভারির আগে অর্ডারটি ফোনে নিশ্চিত করা হবে।</p>
            </div>
            {order?.orderId && (
              <div className="mt-6 inline-flex items-center gap-3 rounded-xl bg-[#f5fbf8] px-4 py-3">
                <span className="text-[14px] font-medium text-[#4f635b]">অর্ডার নম্বর</span>
                <span className="font-display text-[18px] font-extrabold text-[#168568]">#{order.orderId}</span>
              </div>
            )}
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <a href="/track-order" className="btn-primary group flex-1"><PhoneCall className="h-5 w-5" /> অর্ডারের অবস্থা দেখুন <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" /></a>
              <a href="/" className="btn-ghost flex-1"><ArrowLeft className="h-5 w-5" /> হোমপেজে ফিরুন</a>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
