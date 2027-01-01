"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { UserCircle, UsersThree, X } from "@phosphor-icons/react";
import {
  isDefaultDisplayName,
  loadLocalProfile,
  saveLocalProfile,
  type LocalProfile,
} from "@/lib/client-id";

interface DisplayNameModalProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  confirmLabel?: string;
  dismissible?: boolean;
  onConfirm: (profile: LocalProfile) => void;
  onClose?: () => void;
}

export function DisplayNameModal({
  open,
  title = "Choose your display name",
  subtitle = "Friends in the watch party will see this name. It is saved in your browser for future rooms.",
  confirmLabel = "Save & Continue",
  dismissible = true,
  onConfirm,
  onClose,
}: DisplayNameModalProps) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const current = loadLocalProfile();
    setName(isDefaultDisplayName(current.displayName) ? "" : current.displayName);
    setError(null);
    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    if (!open || !dismissible || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, dismissible, onClose]);

  if (!open || typeof document === "undefined") return null;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim().slice(0, 32);
    if (trimmed.length < 2) {
      setError("Enter at least 2 characters so your friends recognize you.");
      return;
    }
    if (isDefaultDisplayName(trimmed)) {
      setError("Pick a personal name instead of a generic Viewer ID.");
      return;
    }
    const existing = loadLocalProfile();
    const updated = saveLocalProfile({
      ...existing,
      displayName: trimmed,
      nameCustomized: true,
    });
    onConfirm(updated);
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="display-name-modal-title"
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 px-4 backdrop-blur-md"
    >
      <div className="popover-enter relative w-full max-w-md rounded-3xl border border-[#FF5C93]/35 bg-[#161124]/96 p-6 shadow-2xl shadow-black/80 backdrop-blur-2xl">
        {dismissible && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="btn-tactile absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08] text-white/75 hover:bg-white/15 hover:text-white"
          >
            <X size={15} weight="bold" />
          </button>
        )}

        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5C93]/15 px-3 py-1 text-[11px] font-semibold text-[#ffb3cd] ring-1 ring-[#FF5C93]/35">
          <UserCircle size={13} weight="fill" className="text-[#FF5C93]" />
          <span>Watch Party Profile</span>
        </div>

        <h2
          id="display-name-modal-title"
          className="mt-3 text-xl font-bold tracking-tight text-white"
        >
          {title}
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-white/65">
          {subtitle}
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="party-display-name"
              className="mb-1.5 block text-xs font-semibold text-white/85"
            >
              Your Display Name
            </label>
            <input
              ref={inputRef}
              id="party-display-name"
              type="text"
              value={name}
              maxLength={32}
              autoComplete="nickname"
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Cisco, Maya, Alex..."
              className="h-12 w-full rounded-full border border-white/18 bg-black/45 px-5 text-base text-white placeholder:text-white/40 focus:border-[#FF5C93] focus:outline-none sm:text-sm"
            />
            {error && (
              <p className="mt-2 text-xs font-medium text-rose-300">{error}</p>
            )}
          </div>

          <button
            type="submit"
            className="btn-tactile inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white px-6 text-sm font-bold text-[#07070b] shadow-lg hover:bg-white/90"
          >
            <UsersThree size={17} weight="fill" className="text-[#FF5C93]" />
            <span>{confirmLabel}</span>
          </button>
        </form>
      </div>
    </div>,
    document.body
  );
}
