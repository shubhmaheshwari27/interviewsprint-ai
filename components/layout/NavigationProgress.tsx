"use client"

import { useEffect, useRef, useState } from "react"
import { usePathname, useSearchParams } from "next/navigation"

const START_EVENT = "isp:navigation-start"

/** Call before a programmatic navigation (router.push / router.replace) to show the top progress bar. */
export function startNavigationProgress() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(START_EVENT))
}

/**
 * Thin progress bar at the top of the window while a page is loading.
 * Starts the moment an internal link is clicked (or startNavigationProgress is called)
 * and finishes when the new page's URL is rendered, so a click always gives instant feedback.
 */
export function NavigationProgress() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [progress, setProgress] = useState<number | null>(null)
  const timers = useRef<number[]>([])

  const clear = () => {
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current = []
  }

  useEffect(() => {
    const start = () => {
      clear()
      setProgress(8)
      // Creep towards 90% while waiting; never reach 100% until the page is there.
      const steps = [[150, 30], [400, 55], [900, 70], [1800, 80], [3500, 88], [7000, 92]] as const
      for (const [ms, value] of steps) timers.current.push(window.setTimeout(() => setProgress((p) => (p === null ? p : Math.max(p, value))), ms))
      // Safety net: never leave the bar stuck (e.g. a navigation that was cancelled).
      timers.current.push(window.setTimeout(() => setProgress(null), 15000))
    }

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as HTMLElement | null)?.closest?.("a")
      if (!a || !a.href || a.target === "_blank" || a.hasAttribute("download")) return
      const url = new URL(a.href, window.location.href)
      if (url.origin !== window.location.origin) return
      const same = url.pathname === window.location.pathname && url.search === window.location.search
      if (same) return // hash links and links to the current page don't navigate
      start()
    }

    document.addEventListener("click", onClick, true)
    window.addEventListener(START_EVENT, start)
    return () => {
      document.removeEventListener("click", onClick, true)
      window.removeEventListener(START_EVENT, start)
      clear()
    }
  }, [])

  // The URL changed → the new page is rendering: finish and fade out.
  useEffect(() => {
    if (progress === null) return
    clear()
    setProgress(100)
    timers.current.push(window.setTimeout(() => setProgress(null), 250))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, searchParams])

  if (progress === null) return null
  return (
    <div
      role="progressbar"
      aria-label="Loading page"
      aria-valuenow={progress}
      aria-valuemin={0}
      aria-valuemax={100}
      className="pointer-events-none fixed inset-x-0 top-0 z-[200] h-0.5"
    >
      <div
        className="h-full bg-primary shadow-[0_0_8px_hsl(var(--primary))] transition-[width,opacity] duration-300 ease-out motion-reduce:transition-none"
        style={{ width: `${progress}%`, opacity: progress >= 100 ? 0 : 1 }}
      />
    </div>
  )
}
