import { render, fireEvent, screen, waitFor, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ signUp: vi.fn(), navigate: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { signUp: mocks.signUp } } }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  useNavigate: () => mocks.navigate,
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));
import { Route } from "@/routes/signup";
beforeEach(() => { vi.clearAllMocks(); });
afterEach(cleanup);
function submit() {
  const Component = Route.options.component;
  if (!Component) throw new Error("Signup component missing");
  render(<Component />);
  fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Fixture Customer" } });
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "fixture@example.com" } });
  fireEvent.change(screen.getByLabelText("Password (8+ characters)"), { target: { value: "Fixture-only-password-827!" } });
  fireEvent.click(screen.getByRole("button", { name: "Create account" }));
}
describe("Direct account registration", () => {
  it("enters the account only after successful registration returns a session", async () => {
    mocks.signUp.mockResolvedValue({ data:{ session:{},user:{id:'fixture'} },error:null });
    submit();
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith({ to:"/account",replace:true }));
    expect(mocks.signUp.mock.calls[0]?.[0]).toMatchObject({ email:'fixture@example.com',options:{data:{full_name:'Fixture Customer'}} });
  });
  it("does not treat a failed registration as signed in", async () => {
    mocks.signUp.mockResolvedValue({ data:{session:null,user:null},error:{message:'weak password'} });
    submit(); await waitFor(() => expect(screen.getByRole('button',{name:'Create account'})).not.toBeDisabled());
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
  it("does not invent a session when hosted auth returns none", async () => {
    mocks.signUp.mockResolvedValue({ data:{session:null,user:{id:'fixture'}},error:null });
    submit(); await waitFor(() => expect(mocks.signUp).toHaveBeenCalled());
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
});