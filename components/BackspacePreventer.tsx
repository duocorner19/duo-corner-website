"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

export default function BackspacePreventer() {
  const pathname = usePathname();
  const router = useRouter();
  const isHome = pathname === "/";

  const scrollToTopImmediate = () => {
    if (typeof window === "undefined") return;
    try {
      if ("scrollRestoration" in window.history) {
        window.history.scrollRestoration = "manual";
      }
      window.scrollTo({
        top: 0,
        left: 0,
        behavior: "instant" as ScrollBehavior,
      });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    } catch {
      window.scrollTo(0, 0);
    }
  };

  const exitWebsite = () => {
    if (typeof window === "undefined") return;
    if (window.history.length > 1) {
      window.history.go(-1);
    } else {
      window.location.href = "about:blank";
    }
  };

  useEffect(() => {
    if (isHome && typeof window !== "undefined") {
      scrollToTopImmediate();
      try {
        window.history.pushState(
          { duoHomeGuard: true },
          "",
          window.location.href,
        );
      } catch {
        // ignore history error
      }
    }

    const handlePopState = () => {
      if (!isHome) {
        requestAnimationFrame(() => scrollToTopImmediate());
        return;
      }

      // মূল পেজে ফিরে এলে একদম টপে রাখবে এবং সরাসরি বের হতে দেবে না
      scrollToTopImmediate();
      requestAnimationFrame(() => scrollToTopImmediate());
      try {
        window.history.pushState(
          { duoHomeGuard: true },
          "",
          window.location.href,
        );
      } catch {
        // ignore history error
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Backspace") return;

      const target = e.target as HTMLElement | null;
      const tagName = target?.tagName?.toUpperCase();
      const isEditable =
        tagName === "INPUT" ||
        tagName === "TEXTAREA" ||
        tagName === "SELECT" ||
        Boolean(target?.isContentEditable);

      // ইনপুট বা টেক্সটবক্সে লিখলে স্বাভাবিক ব্যাকস্পেস কাজ করবে
      if (isEditable) return;

      e.preventDefault();

      if (!isHome) {
        if (window.history.length > 1) {
          router.back();
        } else {
          router.push("/");
        }
        setTimeout(() => scrollToTopImmediate(), 50);
      } else {
        // মূল পেজে থাকলে ব্যাকস্পেসে সরাসরি বের করে দেবে না; ডাবল ক্লিক লাগবে
        scrollToTopImmediate();
      }
    };

    const handleDoubleClick = (e: MouseEvent) => {
      if (!isHome) return;

      const target = e.target as HTMLElement | null;
      const tagName = target?.tagName?.toUpperCase();
      const isInteractive =
        tagName === "INPUT" ||
        tagName === "TEXTAREA" ||
        tagName === "SELECT" ||
        tagName === "BUTTON" ||
        tagName === "A" ||
        Boolean(
          target?.closest(
            'button, a, input, textarea, select, [role="button"]',
          ),
        );

      if (isInteractive) return;

      exitWebsite();
    };

    window.addEventListener("popstate", handlePopState);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("dblclick", handleDoubleClick);

    return () => {
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("dblclick", handleDoubleClick);
    };
  }, [isHome, router]);

  return null;
}
