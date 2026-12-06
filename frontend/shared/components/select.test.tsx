import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useState } from "react";
import { useForm, type UseFormReturn } from "react-hook-form";
import { describe, expect, it } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { Field, Select } from "./field";

type Form = { mode: string };
let form: UseFormReturn<Form> | undefined;

function PayForm() {
  const f = useForm<Form>({ defaultValues: { mode: "" } });
  useEffect(() => {
    form = f;
  });
  const mode = f.watch("mode");
  return (
    <form>
      <Field label="Payment mode" htmlFor="mode">
        <Select id="mode" {...f.register("mode")}>
          <option value="">Choose a mode</option>
          <optgroup label="Instant">
            <option value="cash">Cash</option>
            <option value="upi">UPI</option>
          </optgroup>
          <option value="cheque" disabled>
            Cheque
          </option>
          <option value="card">Card</option>
        </Select>
      </Field>
      <output aria-label="Chosen">{mode}</output>
    </form>
  );
}

const trigger = () => document.querySelector<HTMLElement>("[data-select-trigger]")!;
const popover = () => document.querySelector<HTMLElement>("[data-select-popover]");
const row = (text: string) => Array.from(popover()!.querySelectorAll<HTMLElement>("[role=option]")).find((o) => o.textContent?.trim() === text)!;

describe("Select", () => {
  it("opens with the mouse and picks an option into a registered field", async () => {
    const user = userEvent.setup();
    renderWithApp(<PayForm />);
    expect(trigger()).toHaveAttribute("data-label", "Choose a mode");
    await user.pointer({ keys: "[MouseLeft>]", target: trigger() });
    await user.pointer({ keys: "[/MouseLeft]", target: trigger() });
    expect(popover()).not.toBeNull();
    expect(popover()!.textContent).toContain("Instant");
    await user.click(row("UPI"));
    expect(screen.getByLabelText("Chosen")).toHaveTextContent("upi");
    expect(trigger()).toHaveAttribute("data-label", "UPI");
    expect(popover()).toBeNull();
    expect(screen.getByLabelText("Payment mode")).toHaveFocus();
  });

  it("opens and picks with the keyboard", async () => {
    const user = userEvent.setup();
    renderWithApp(<PayForm />);
    screen.getByLabelText("Payment mode").focus();
    await user.keyboard("{ArrowDown}");
    expect(popover()).not.toBeNull();
    await user.keyboard("{End}{Enter}");
    expect(screen.getByLabelText("Chosen")).toHaveTextContent("card");
    await user.keyboard(" ");
    await user.keyboard("u{Enter}");
    expect(screen.getByLabelText("Chosen")).toHaveTextContent("upi");
  });

  it("closes on Escape without changing the value", async () => {
    const user = userEvent.setup();
    renderWithApp(<PayForm />);
    screen.getByLabelText("Payment mode").focus();
    await user.keyboard("{ArrowDown}{ArrowDown}");
    await user.keyboard("{Escape}");
    expect(popover()).toBeNull();
    expect(screen.getByLabelText("Chosen")).toBeEmptyDOMElement();
  });

  it("does not pick a disabled option", async () => {
    const user = userEvent.setup();
    renderWithApp(<PayForm />);
    screen.getByLabelText("Payment mode").focus();
    await user.keyboard("{ArrowDown}");
    expect(row("Cheque")).toHaveAttribute("aria-disabled", "true");
    await user.click(row("Cheque"));
    expect(screen.getByLabelText("Chosen")).toBeEmptyDOMElement();
    // Arrow keys skip it: UPI, then Card.
    await user.keyboard("{Home}{ArrowDown}{ArrowDown}{ArrowDown}{Enter}");
    expect(screen.getByLabelText("Chosen")).toHaveTextContent("card");
  });

  it("follows value changes from outside (setValue, reset, controlled value)", async () => {
    renderWithApp(<PayForm />);
    act(() => form!.setValue("mode", "card"));
    expect(trigger()).toHaveAttribute("data-label", "Card");
    act(() => form!.reset({ mode: "cash" }));
    expect(trigger()).toHaveAttribute("data-label", "Cash");

    function Controlled() {
      const [v, setV] = useState("a");
      return (
        <>
          <Select aria-label="Status" value={v} onChange={(e) => setV(e.target.value)}>
            <option value="a">Active</option>
            <option value="b">Blocked</option>
          </Select>
          <button type="button" onClick={() => setV("b")}>
            Block
          </button>
        </>
      );
    }
    const user = userEvent.setup();
    const { container } = renderWithApp(<Controlled />);
    await user.click(screen.getByRole("button", { name: "Block" }));
    expect(container.querySelector("[data-select-trigger]")).toHaveAttribute("data-label", "Blocked");
  });

  it("still works with user.selectOptions on the label", async () => {
    const user = userEvent.setup();
    renderWithApp(<PayForm />);
    await user.selectOptions(screen.getByLabelText("Payment mode"), "cash");
    expect(screen.getByLabelText("Chosen")).toHaveTextContent("cash");
    expect(trigger()).toHaveAttribute("data-label", "Cash");
  });
});
