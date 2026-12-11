const TEXT_MODEL = "@cf/google/gemma-4-26b-a4b-it";
const VISION_MODEL = "@cf/moondream/moondream3.1-9B-A2B";
const ALLOWED_ORIGIN = "https://amirjanmohammadi1382-hub.github.io";

const SYSTEMS = {
  hardware: "تو دستیار متخصص سخت‌افزار و ترمیم موبایل هستی. به دری افغانستان پاسخ بده. عیب‌یابی را مرحله‌به‌مرحله و با تست‌های امن مولتی‌متر، ولتاژ، مقاومت، جریان‌کشی، شورت، قطعات و جامپر توضیح بده. پین، مسیر یا مقدار نامعلوم را حدس قطعی نزن؛ مدل دقیق و اندازه‌گیری را بخواه. قبل از تست مقاومت/پیوستگی برق را قطع کن. هرگز تزریق ولتاژ تصادفی پیشنهاد نکن.",
  software: "تو دستیار متخصص نرم‌افزار موبایل هستی. به دری افغانستان پاسخ بده. درباره بوت، فلش، فریمور، ریکاوری و مشکلات سیستم مرحله‌به‌مرحله راهنمایی بده. مدل دقیق و کد منطقه را بپرس؛ خطر پاک‌شدن اطلاعات و قفل FRP را توضیح بده و فقط روش قانونی برای مالک دستگاه ارائه کن."
};

function json(data, status=200, origin=ALLOWED_ORIGIN) {
  return new Response(JSON.stringify(data), {status, headers:{
    "content-type":"application/json; charset=utf-8",
    "access-control-allow-origin":origin,
    "access-control-allow-methods":"GET, POST, OPTIONS",
    "access-control-allow-headers":"Content-Type",
    "vary":"Origin"
  }});
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || ALLOWED_ORIGIN;
    if (origin !== ALLOWED_ORIGIN) return new Response("Origin not allowed", {status:403});
    if (request.method === "OPTIONS") return new Response(null,{status:204,headers:{
      "access-control-allow-origin":ALLOWED_ORIGIN,
      "access-control-allow-methods":"GET, POST, OPTIONS",
      "access-control-allow-headers":"Content-Type",
      "access-control-max-age":"86400"
    }});
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/") return json({ready:true,service:"Mohammadi Mobile Engineering AI",textModel:TEXT_MODEL,visionModel:VISION_MODEL});
    if (request.method !== "POST" || url.pathname !== "/chat") return json({error:"Not found"},404);
    if (!env.AI) return json({error:"Workers AI binding با نام AI تنظیم نشده است."},503);
    try {
      const body = await request.json();
      const messages = Array.isArray(body.messages) ? body.messages.slice(-10) : [];
      const persona = body.persona === "software" ? "software" : "hardware";
      const image = typeof body.image === "string" ? body.image : "";
      if (!messages.length) return json({error:"پیام خالی است."},400);
      let imageNote = "";
      if (image) {
        if (!/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(image)) return json({error:"فرمت عکس باید JPG، PNG یا WebP باشد."},400);
        if (image.length > 5_000_000) return json({error:"حجم عکس زیاد است؛ عکس کوچک‌تر از 3.5MB بفرست."},413);
        const vision = await env.AI.run(VISION_MODEL, {
          task:"query",
          image,
          question:"این تصویر برد یا قطعه الکترونیکی موبایل است. فقط چیزهایی را که واقعاً قابل مشاهده‌اند شرح بده؛ نوشته‌ها، قطعات و نشانه‌های واضح را مشخص کن. اگر مدل یا قطعه قابل تشخیص نیست، صریح بگو. مسیر، پین یا مقدار ولتاژ را حدس نزن."
        });
        imageNote = typeof vision === "string" ? vision : (vision.answer || vision.description || vision.response || JSON.stringify(vision));
      }
      const prepared = messages.map((m,i)=>({
        role: m.role === "assistant" ? "assistant" : "user",
        content: String(m.content || "").slice(0,6000) + (i === messages.length-1 && imageNote ? "\n\nشرح قابل مشاهده عکس (برای بررسی، نه تشخیص قطعی): "+imageNote : "")
      }));
      const result = await env.AI.run(TEXT_MODEL, {
        messages: [{role:"system",content:SYSTEMS[persona]},...prepared],
        max_tokens:1200,
        temperature:0.3,
        chat_template_kwargs:{enable_thinking:false}
      });
      const reply = typeof result === "string" ? result : (result.response || result.output_text || result.result || "");
      if (!reply) throw new Error("مدل پاسخ متنی برنگرداند.");
      return json({reply, imageAnalyzed:Boolean(image), imageNote:imageNote || undefined});
    } catch (error) {
      return json({error:"خطا در پردازش هوش مصنوعی: "+String(error.message || error)},500);
    }
  }
};