import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { DatePicker, MonthPicker } from "./date-picker";
import { Field } from "./field";

function Form({ onSubmit, min, max, initial = "" }: { onSubmit?: (v: { day: string }) => void; min?: string; max?: string; initial?: string }) {
  const { register, handleSubmit } = useForm({ defaultValues: { day: initial } });
  return (
    <form onSubmit={handleSubmit((v) => onSubmit?.(v))}>
      <Field label="Day" htmlFor="day">
        <DatePicker id="day" min={min} max={max} {...register("day")} />
      </Field>
      <button type="submit">Save</button>
    </form>
  );
}

describe("DatePicker", () => {
  it("opens a calendar on the current value", async () => {
    const user = userEvent.setup();
    renderWithApp(<Form initial="2026-03-15" />);
    await user.click(screen.getByRole("button", { name: "Choose date" }));
    expect(screen.getByRole("dialog", { name: "Choose date" })).toBeInTheDocument();
    expect(screen.getByText("March 2026")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /15 March 2026/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("picks a day into a registered react-hook-form field", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderWithApp(<Form initial="2026-03-15" onSubmit={onSubmit} />);
    await user.click(screen.getByRole("button", { name: "Choose date" }));
    await user.click(screen.getByRole("button", { name: /20 March 2026/ }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Day")).toHaveValue("2026-03-20");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(onSubmit).toHaveBeenCalledWith({ day: "2026-03-20" });
  });

  it("clears the value", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderWithApp(<Form initial="2026-03-15" onSubmit={onSubmit} />);
    await user.click(screen.getByRole("button", { name: "Choose date" }));
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByLabelText("Day")).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(onSubmit).toHaveBeenCalledWith({ day: "" });
  });

  it("moves with arrow keys, picks with Enter and closes on Escape back to the button", async () => {
    const user = userEvent.setup();
    renderWithApp(<Form initial="2026-03-15" />);
    const button = screen.getByRole("button", { name: "Choose date" });
    await user.click(button);
    expect(screen.getByRole("button", { name: /15 March 2026/ })).toHaveFocus();
    await user.keyboard("{ArrowRight}{ArrowDown}");
    expect(screen.getByRole("button", { name: /23 March 2026/ })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByLabelText("Day")).toHaveValue("2026-03-23");
    await user.click(button);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it("disables days outside min and max", async () => {
    const user = userEvent.setup();
    renderWithApp(<Form initial="2026-03-15" min="2026-03-10" max="2026-03-20" />);
    await user.click(screen.getByRole("button", { name: "Choose date" }));
    expect(screen.getByRole("button", { name: / 9 March 2026/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /21 March 2026/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: / 10 March 2026/ })).toBeEnabled();
  });

  it("jumps to another month and year from the title", async () => {
    const user = userEvent.setup();
    renderWithApp(<Form initial="2026-03-15" />);
    await user.click(screen.getByRole("button", { name: "Choose date" }));
    await user.click(screen.getByRole("button", { name: /choose month and year/ }));
    await user.click(screen.getByRole("button", { name: /choose year/ }));
    await user.click(screen.getByRole("button", { name: "Previous years" }));
    await user.click(screen.getByRole("button", { name: "2010" }));
    await user.click(screen.getByRole("button", { name: "August 2010" }));
    expect(screen.getByText("August 2010")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /15 August 2010/ }));
    expect(screen.getByLabelText("Day")).toHaveValue("2010-08-15");
  });

  it("MonthPicker picks a year, then a month", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithApp(<MonthPicker aria-label="Month" value="2026-03" onChange={(e) => onChange(e.target.value)} />);
    await user.click(screen.getByRole("button", { name: "Choose month" }));
    await user.click(screen.getByRole("button", { name: /choose year/ }));
    await user.click(screen.getByRole("button", { name: "2024" }));
    await user.click(screen.getByRole("button", { name: "May 2024" }));
    expect(onChange).toHaveBeenCalledWith("2024-05");
  });

  it("MonthPicker picks a month into a controlled field", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithApp(<MonthPicker aria-label="Month" value="2026-03" onChange={(e) => onChange(e.target.value)} />);
    await user.click(screen.getByRole("button", { name: "Choose month" }));
    await user.click(screen.getByRole("button", { name: "July 2026" }));
    expect(onChange).toHaveBeenCalledWith("2026-07");
  });
});
