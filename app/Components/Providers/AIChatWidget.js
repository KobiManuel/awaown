"use client";

import { useState, useRef, useEffect } from "react";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import Image from "next/image";
import { useSendAssistantMessageMutation } from "@/lib/api/assistantApi";
import { WHATSAPP_URL } from "@/lib/site-config";

// Same set of routes PublicWhatsAppButton excludes - dashboards, auth flows
// and checkout-adjacent screens shouldn't get a floating chat bubble.
const EXCLUDED = [
  "/dashboard",
  "/merchant",
  "/partner",
  "/admin",
  "/login",
  "/signup",
  "/onboarding",
  "/maintenance",
];

const WELCOME = {
  role: "assistant",
  text: "Hi! I'm the AwaOwn shopping assistant. Tell me what you're looking for, e.g. \"wireless earbuds\" or \"ankara dress\", and I'll find it for you.",
  products: [],
  needsHuman: false,
};

function ProductCard({ product }) {
  return (
    <a
      href={product.url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex gap-3 rounded-xl border border-grey-100 bg-white p-2 transition hover:border-awaown-purple/40 hover:shadow-sm"
    >
      <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-grey-100">
        {product.image ? (
          <Image
            src={product.image}
            alt={product.title}
            fill
            sizes="56px"
            className="object-cover"
          />
        ) : null}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-grey-p600">{product.title}</p>
        <p className="text-sm font-semibold text-awaown-purple">{product.priceLabel}</p>
        {product.options ? (
          <p className="truncate text-xs text-grey-400">{product.options}</p>
        ) : null}
        <span className="mt-0.5 inline-block text-xs font-medium text-awaown-purple-deep underline">
          View & Buy
        </span>
      </div>
    </a>
  );
}

export default function AIChatWidget() {
  const pathname = usePathname() || "/";
  const excluded = EXCLUDED.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState([WELCOME]);
  const [limited, setLimited] = useState(false);
  const [sendMessage, { isLoading }] = useSendAssistantMessageMutation();
  const scrollRef = useRef(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isLoading, open]);

  if (excluded) return null;

  async function handleSend(e) {
    e.preventDefault();
    const text = input.trim();
    if (!text || isLoading || limited) return;

    setMessages((prev) => [...prev, { role: "user", text }]);
    setInput("");

    try {
      const res = await sendMessage(text).unwrap();
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: res.reply,
          products: res.products || [],
          needsHuman: res.needsHuman,
        },
      ]);
      if (res.limited) setLimited(true);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "Sorry, something went wrong on my end. Please try again in a moment.",
          products: [],
          needsHuman: true,
        },
      ]);
    }
  }

  return (
    <>
      <motion.button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? "Close AwaOwn assistant" : "Chat with AwaOwn assistant"}
        initial={{ opacity: 0, scale: 0.6, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ delay: 0.6, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        whileHover={{ scale: 1.08 }}
        whileTap={{ scale: 0.95 }}
        className="fixed bottom-5 right-5 z-[60] flex h-14 w-14 items-center justify-center rounded-full bg-awaown-purple text-white shadow-xl shadow-awaown-purple/30"
      >
        {!open && (
          <span className="absolute inset-0 animate-ping rounded-full bg-awaown-purple opacity-40" />
        )}
        <span className="relative">
          {open ? (
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor">
              <path d="M12 2C6.477 2 2 5.94 2 10.8c0 2.6 1.287 4.93 3.33 6.55-.11.99-.42 2.26-1.1 3.4a.6.6 0 0 0 .68.88c1.78-.47 3.2-1.23 4.1-1.8.94.24 1.94.37 2.99.37 5.523 0 10-3.94 10-8.8S17.523 2 12 2Z" />
            </svg>
          )}
        </span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="fixed bottom-24 right-5 z-[60] flex h-[32rem] max-h-[75vh] w-[23rem] max-w-[92vw] flex-col overflow-hidden rounded-2xl border border-grey-100 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between bg-awaown-purple px-4 py-3 text-white">
              <div>
                <p className="text-sm font-semibold">AwaOwn Assistant</p>
                <p className="text-xs text-white/80">Ask about any product</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="rounded-full p-1 hover:bg-white/10"
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-grey-100/40 px-3 py-3">
              {messages.map((m, i) => (
                <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
                  <div
                    className={
                      m.role === "user"
                        ? "max-w-[85%] rounded-2xl rounded-br-sm bg-awaown-purple px-3 py-2 text-sm text-white"
                        : "max-w-[90%] space-y-2"
                    }
                  >
                    {m.role === "assistant" ? (
                      <div className="whitespace-pre-line rounded-2xl rounded-bl-sm bg-white px-3 py-2 text-sm text-grey-p600 shadow-sm">
                        {m.text}
                      </div>
                    ) : (
                      m.text
                    )}
                    {m.role === "assistant" && m.products?.length > 0 && (
                      <div className="space-y-2">
                        {m.products.map((p) => (
                          <ProductCard key={p.slug} product={p} />
                        ))}
                      </div>
                    )}
                    {m.role === "assistant" && m.needsHuman && (
                      <a
                        href={WHATSAPP_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block rounded-full bg-[#25D366]/10 px-3 py-1.5 text-xs font-medium text-[#128C3E]"
                      >
                        Chat with our team on WhatsApp
                      </a>
                    )}
                  </div>
                </div>
              ))}
              {isLoading && (
                <div className="flex justify-start">
                  <div className="flex gap-1 rounded-2xl rounded-bl-sm bg-white px-3 py-2.5 shadow-sm">
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-grey-400 [animation-delay:-0.3s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-grey-400 [animation-delay:-0.15s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-grey-400" />
                  </div>
                </div>
              )}
            </div>

            <form onSubmit={handleSend} className="flex items-center gap-2 border-t border-grey-100 bg-white p-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={limited}
                placeholder={
                  limited
                    ? "Daily question limit reached"
                    : "Type a product you're looking for..."
                }
                className="flex-1 rounded-full border border-grey-100 bg-grey-100/50 px-3 py-2 text-sm text-grey-p600 outline-none focus:border-awaown-purple disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={!input.trim() || isLoading || limited}
                aria-label="Send"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-awaown-purple text-white disabled:opacity-40"
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                  <path d="M2 21l21-9L2 3v7l15 2-15 2z" />
                </svg>
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
