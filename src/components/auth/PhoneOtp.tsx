import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { AuthField, AuthMessage } from "@/components/auth/AuthShell";
import { otpSchema, phoneLoginOptions, phoneSchema, PHONE_RESEND_SECONDS } from "@/lib/phone-auth";

export function PhoneOtp({ linking = false, onSuccess }: { linking?: boolean; onSuccess: () => void }) {
  const [phone, setPhone] = useState("+91");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  useEffect(() => {
    if (!remaining) return;
    const timer = window.setTimeout(() => setRemaining((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [remaining]);

  async function send() {
    if (busy || remaining) return;
    const parsed = phoneSchema.safeParse(phone);
    if (!parsed.success) { setMessage(parsed.error.issues[0]?.message ?? "Check your mobile number."); return; }
    setBusy(true); setMessage(""); setSuccess(false);
    try {
      const result = linking
        ? sentTo ? await supabase.auth.resend({ type: "phone_change", phone: sentTo }) : await supabase.auth.updateUser({ phone: parsed.data })
        : await supabase.auth.signInWithOtp(phoneLoginOptions(parsed.data));
      if (result.error) throw result.error;
      setSentTo(parsed.data); setCode(""); setRemaining(PHONE_RESEND_SECONDS);
      setMessage("An SMS code has been requested. Enter the code when it arrives."); setSuccess(true);
    } catch (error) {
      const text = error instanceof Error ? error.message : "";
      setMessage(/disabled|provider|configuration|unsupported/i.test(text)
        ? "Mobile sign-in is not configured yet. Please use email and password."
        : /rate|too many|seconds/i.test(text)
          ? "Too many requests. Please wait before trying again."
          : linking ? "We couldn't send the code. Check the number and try again."
            : "We couldn't send a code. Sign in with email first and verify your mobile number in your account.");
      setRemaining(PHONE_RESEND_SECONDS);
    } finally { setBusy(false); }
  }

  async function verify() {
    if (busy || !sentTo) return;
    const parsed = otpSchema.safeParse(code);
    if (!parsed.success) { setSuccess(false); setMessage("Enter the 6-digit SMS code."); return; }
    setBusy(true); setMessage(""); setSuccess(false);
    try {
      const { data, error } = await supabase.auth.verifyOtp({ phone: sentTo, token: parsed.data, type: linking ? "phone_change" : "sms" });
      if (error || !data.user || (!linking && !data.session)) throw error ?? new Error("No authenticated session");
      setCode(""); setMessage(linking ? "Your mobile number is verified." : "Signed in successfully."); setSuccess(true);
      onSuccess();
    } catch { setMessage("The code is invalid or has expired. Check it or request a new code."); }
    finally { setBusy(false); }
  }

  return <div className="space-y-5">
    {message && <AuthMessage tone={success ? "info" : "error"}>{message}</AuthMessage>}
    <AuthField id={linking ? "verify-mobile" : "login-mobile"} label="Mobile number with country code" type="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} disabled={busy || Boolean(sentTo)} maxLength={20} />
    {sentTo && <AuthField id="sms-code" label="SMS verification code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} maxLength={6} />}
    {sentTo && <Button variant="lux" className="h-13 w-full" disabled={busy} onClick={verify}>{busy ? "Verifying…" : linking ? "Verify mobile number" : "Verify and sign in"}</Button>}
    <Button variant={sentTo ? "luxOutline" : "lux"} className="h-13 w-full" disabled={busy || remaining > 0} onClick={send}>{remaining ? `Resend in ${remaining}s` : sentTo ? "Resend code" : "Send SMS code"}</Button>
    {sentTo && <Button variant="link" disabled={busy} onClick={() => { setSentTo(""); setCode(""); setMessage(""); }}>Change mobile number</Button>}
  </div>;
}