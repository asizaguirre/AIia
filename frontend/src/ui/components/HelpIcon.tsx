import React, { useState, useRef, useEffect } from "react";

interface HelpIconProps {
  /** Unique key for this help topic - used to fetch explanation from Internal Help Agent */
  topic: string;
  /** Optional custom fallback explanation if agent is not available */
  fallbackExplanation?: string;
  /** Optional context to pass to the agent for more relevant help */
  context?: Record<string, string>;
  /** Size of the icon */
  size?: "sm" | "md" | "lg";
  /** Position of tooltip */
  position?: "top" | "bottom" | "left" | "right";
}

/**
 * HelpIcon - Shows a "?" icon that displays contextual help on hover/click.
 * Fetches explanations from the Internal Help Agent (RAG-enabled) with fallback.
 */
export const HelpIcon: React.FC<HelpIconProps> = ({
  topic,
  fallbackExplanation,
  context = {},
  size = "md",
  position = "top",
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [explanation, setExplanation] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const sizeClasses = {
    sm: "h-5 w-5 text-xs",
    md: "h-6 w-6 text-sm",
    lg: "h-7 w-7 text-base",
  };

  const positionClasses = {
    top: "bottom-full left-1/2 -translate-x-1/2 mb-2",
    bottom: "top-full left-1/2 -translate-x-1/2 mt-2",
    left: "right-full top-1/2 -translate-y-1/2 mr-2",
    right: "left-full top-1/2 -translate-y-1/2 ml-2",
  };

  const fetchExplanation = async () => {
    if (explanation !== null) return; // Already loaded

    setIsLoading(true);
    try {
      const session = (window as any).__ALEX_SESSION__;
      const token = session?.accessToken;

      if (token) {
        const response = await fetch(`/api/internal/help/explain`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ topic, context }),
        });

        if (response.ok) {
          const data = await response.json();
          if (data.success && data.explanation) {
            setExplanation(data.explanation);
            setIsLoading(false);
            return;
          }
        }
      }
    } catch (e) {
      console.warn("Failed to fetch help from Internal Agent:", e);
    }

    // Fallback to local explanation
    setExplanation(fallbackExplanation || "Nenhuma explicação disponível para este tópico.");
    setIsLoading(false);
  };

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsOpen(!isOpen);
    if (!isOpen) {
      fetchExplanation();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleClick(e as any);
    }
  };

  // Close on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (tooltipRef.current && !tooltipRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener("mousedown", handleOutsideClick);
    }
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [isOpen]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        className={`flex items-center justify-center rounded-full border border-slate-300 bg-slate-50 text-slate-600 transition hover:bg-slate-100 hover:border-slate-400 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 ${sizeClasses[size]}`}
        aria-label="Ajuda"
        aria-expanded={isOpen}
        aria-describedby={isOpen ? `help-tooltip-${topic}` : undefined}
        title="Clique para ajuda contextual"
      >
        ?
      </button>

      {isOpen && (
        <div
          ref={tooltipRef}
          id={`help-tooltip-${topic}`}
          role="tooltip"
          className={`fixed z-50 max-w-xs rounded-xl border border-slate-200 bg-white p-4 shadow-lg ${positionClasses[position]}`}
          style={{
            top: triggerRef.current?.getBoundingClientRect().bottom,
            left: triggerRef.current?.getBoundingClientRect().left,
          }}
        >
          <div className="flex items-start gap-2">
            <span className="flex-shrink-0 mt-0.5 text-slate-400">💡</span>
            <div className="flex-1 min-w-0">
              {isLoading ? (
                <div className="flex items-center gap-2 text-sm text-slate-500">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-500" />
                  Carregando ajuda...
                </div>
              ) : (
                <p className="text-sm text-slate-700 leading-relaxed">{explanation}</p>
              )}
            </div>
            <button
              onClick={() => setIsOpen(false)}
              className="flex-shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
              aria-label="Fechar"
            >
              ✕
            </button>
          </div>

          {/* Arrow pointer */}
          <div
            className="absolute"
            style={{
              ...(position === "top" && { bottom: "-5px", left: "50%", transform: "translateX(-50%) rotate(45deg)" }),
              ...(position === "bottom" && { top: "-5px", left: "50%", transform: "translateX(-50%) rotate(45deg)" }),
              ...(position === "left" && { right: "-5px", top: "50%", transform: "translateY(-50%) rotate(45deg)" }),
              ...(position === "right" && { left: "-5px", top: "50%", transform: "translateY(-50%) rotate(45deg)" }),
            }}
          >
            <div className="h-2.5 w-2.5 bg-white border-r border-b border-slate-200" />
          </div>
        </div>
      )}
    </>
  );
};

export default HelpIcon;