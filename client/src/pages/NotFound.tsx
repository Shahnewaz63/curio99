import { ArrowLeft, BookOpen } from "lucide-react";
import BrandBar from "@/components/BrandBar";

export default function NotFound() {
  return (
    <div lang="bn" className="bangla-page min-h-screen bg-white text-[#10322a]">
      <BrandBar />
      <main className="hero-bg flex min-h-[calc(100vh-60px)] items-center justify-center px-4 py-10 sm:min-h-[calc(100vh-70px)]">
        <section className="card w-full max-w-md p-6 text-center sm:p-10">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#ecf8f2] text-[#168568]"><BookOpen className="h-8 w-8" /></div>
          <p className="mt-5 font-display text-[44px] font-extrabold leading-none text-[#168568] sm:text-[56px]">৪০৪</p>
          <h1 className="mt-3 font-display !text-[22px] font-extrabold sm:!text-[26px]">পৃষ্ঠাটি পাওয়া যায়নি</h1>
          <p className="mt-3 text-[15px] leading-7 text-[#3d544b]">দুঃখিত, আপনি যে পাতাটি খুঁজছেন সেটি পাওয়া যায়নি। পাতাটি সরানো বা মুছে ফেলা হয়ে থাকতে পারে।</p>
          <a href="/" className="btn-primary mt-6 w-full"><ArrowLeft className="h-5 w-5" /> হোমপেজে ফিরুন</a>
        </section>
      </main>
    </div>
  );
}
