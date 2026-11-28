import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ send:vi.fn(),verify:vi.fn(),update:vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase:{ auth:{ signInWithOtp:mocks.send,verifyOtp:mocks.verify,updateUser:mocks.update } } }));
import { PhoneOtp } from "@/components/auth/PhoneOtp";
beforeEach(() => { vi.clearAllMocks(); mocks.send.mockResolvedValue({ error:null }); mocks.update.mockResolvedValue({ error:null }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
async function start(linking=false) {
  const success=vi.fn(); render(<PhoneOtp linking={linking} onSuccess={success} />);
  fireEvent.change(screen.getByLabelText("Mobile number with country code"),{target:{value:"+919876543210"}});
  fireEvent.click(screen.getByRole("button",{name:"Send SMS code"}));
  await screen.findByLabelText("SMS verification code");
  return success;
}
describe("Hosted OTP verification and resend protections", () => {
  it("requests login without creating any user",async () => {
    await start(); expect(mocks.send).toHaveBeenCalledWith({phone:"+919876543210",options:{shouldCreateUser:false}});
  });
  it("does not authenticate invalid or expired hosted codes",async () => {
    mocks.verify.mockResolvedValue({data:{user:null,session:null},error:{message:"Token expired"}});
    const success=await start(); fireEvent.change(screen.getByLabelText("SMS verification code"),{target:{value:"123456"}});
    fireEvent.click(screen.getByRole("button",{name:"Verify and sign in"}));
    await waitFor(() => expect(mocks.verify).toHaveBeenCalledWith({phone:"+919876543210",token:"123456",type:"sms"}));
    expect(success).not.toHaveBeenCalled();
  });
  it("accepts login only with a hosted authenticated session",async () => {
    mocks.verify.mockResolvedValue({data:{user:{id:"existing-user"},session:{}},error:null});
    const success=await start(); fireEvent.change(screen.getByLabelText("SMS verification code"),{target:{value:"123456"}});
    fireEvent.click(screen.getByRole("button",{name:"Verify and sign in"})); await waitFor(() => expect(success).toHaveBeenCalledOnce());
  });
  it("links and verifies the phone on the existing signed-in identity",async () => {
    mocks.verify.mockResolvedValue({data:{user:{id:"existing-user"}},error:null});
    const success=await start(true);
    expect(mocks.update).toHaveBeenCalledWith({phone:"+919876543210"}); expect(mocks.send).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("SMS verification code"),{target:{value:"123456"}});
    fireEvent.click(screen.getByRole("button",{name:"Verify mobile number"}));
    await waitFor(() => expect(mocks.verify).toHaveBeenCalledWith({phone:"+919876543210",token:"123456",type:"phone_change"}));
    expect(success).toHaveBeenCalledOnce();
  });
  it("prevents another UI SMS request until the sixty-second cooldown expires",async () => {
    vi.useFakeTimers(); const success=vi.fn(); render(<PhoneOtp onSuccess={success} />);
    fireEvent.change(screen.getByLabelText("Mobile number with country code"),{target:{value:"+919876543210"}});
    await act(async () => { fireEvent.click(screen.getByRole("button",{name:"Send SMS code"})); });
    fireEvent.click(screen.getByRole("button",{name:"Resend in 60s"})); expect(mocks.send).toHaveBeenCalledTimes(1);
    for(let i=0;i<60;i++) await act(async () => { vi.advanceTimersByTime(1000); });
    await act(async () => { fireEvent.click(screen.getByRole("button",{name:"Resend code"})); });
    expect(mocks.send).toHaveBeenCalledTimes(2);
  });
});