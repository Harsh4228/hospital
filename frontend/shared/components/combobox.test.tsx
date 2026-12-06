import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";
import { renderWithApp } from "@/shared/test/render";
import { Combobox, type ComboboxOption } from "./combobox";
import { Field } from "./field";

const doctors: ComboboxOption[] = [
  { value: "d1", label: "Dr Meera Iyer", caption: "General medicine · 09:00–13:00" },
  { value: "d2", label: "Dr Arjun Nair", caption: "Orthopaedics · On leave", disabled: true },
  { value: "d3", label: "Dr Kavya Reddy", caption: "Paediatrics · 14:00–18:00" },
];

function Picker(props: { options?: ComboboxOption[]; loading?: boolean; onChange?: (v: string) => void; onSearchChange?: (s: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <Field label="Doctor" htmlFor="doctor">
      <Combobox
        id="doctor"
        value={value}
        options={props.options ?? doctors}
        loading={props.loading}
        onSearchChange={props.onSearchChange}
        emptyMessage="No doctor by that name."
        onChange={(v) => {
          setValue(v);
          props.onChange?.(v);
        }}
      />
    </Field>
  );
}

describe("Combobox", () => {
  it("opens with the arrow key, skips options that cannot be chosen and chooses with Enter", async () => {
    const onChange = vi.fn();
    renderWithApp(<Picker onChange={onChange} />);
    const box = screen.getByRole("combobox", { name: "Doctor" });
    expect(box).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(box);
    await userEvent.keyboard("{Escape}");
    expect(box).toHaveAttribute("aria-expanded", "false");

    await userEvent.keyboard("{ArrowDown}");
    expect(box).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("listbox")).toBeVisible();
    const first = screen.getByRole("option", { name: /Meera Iyer/ });
    expect(box).toHaveAttribute("aria-activedescendant", first.id);

    // Dr Nair is on leave: the next arrow goes straight to Dr Reddy.
    await userEvent.keyboard("{ArrowDown}");
    expect(box).toHaveAttribute("aria-activedescendant", screen.getByRole("option", { name: /Kavya Reddy/ }).id);
    await userEvent.keyboard("{Enter}");

    expect(onChange).toHaveBeenCalledWith("d3");
    expect(box).toHaveValue("Dr Kavya Reddy");
    expect(box).toHaveAttribute("aria-expanded", "false");
  });

  it("filters as the user types, on the name and the caption line", async () => {
    renderWithApp(<Picker />);
    const box = screen.getByRole("combobox", { name: "Doctor" });
    // "paed" or "paedi" would also match "Orthopaedics".
    await userEvent.type(box, "paedia");
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByRole("option", { name: /Kavya Reddy/ })).toHaveTextContent("Paediatrics");

    await userEvent.clear(box);
    await userEvent.type(box, "zzz");
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(screen.getByText("No doctor by that name.")).toBeInTheDocument();
  });

  it("chooses an option by clicking it", async () => {
    const onChange = vi.fn();
    renderWithApp(<Picker onChange={onChange} />);
    await userEvent.click(screen.getByRole("combobox", { name: "Doctor" }));
    await userEvent.click(screen.getByRole("option", { name: /Meera Iyer/ }));
    expect(onChange).toHaveBeenCalledWith("d1");
  });

  it("shows placeholder rows while the options load, not the word Loading", async () => {
    renderWithApp(<Picker options={[]} loading />);
    await userEvent.click(screen.getByRole("combobox", { name: "Doctor" }));
    expect(screen.getByRole("status")).toHaveTextContent("Finding options");
    expect(screen.queryByText(/^Loading/)).not.toBeInTheDocument();
  });

  it("leaves searching to the caller with async options", async () => {
    const onSearchChange = vi.fn();
    renderWithApp(<Picker onSearchChange={onSearchChange} />);
    await userEvent.type(screen.getByRole("combobox", { name: "Doctor" }), "kav");
    expect(onSearchChange).toHaveBeenLastCalledWith("kav");
    // The caller's options are shown as given.
    expect(screen.getAllByRole("option")).toHaveLength(3);
  });

  it("works with React Hook Form through a Controller", async () => {
    const onSubmit = vi.fn();
    function Form() {
      const { control, handleSubmit } = useForm({ defaultValues: { doctorId: "" } });
      return (
        <form onSubmit={handleSubmit(onSubmit)}>
          <Field label="Doctor" htmlFor="form-doctor">
            <Controller control={control} name="doctorId" render={({ field }) => <Combobox id="form-doctor" options={doctors} {...field} />} />
          </Field>
          <button type="submit">Book appointment</button>
        </form>
      );
    }
    renderWithApp(<Form />);
    await userEvent.click(screen.getByRole("combobox", { name: "Doctor" }));
    await userEvent.click(screen.getByRole("option", { name: /Meera Iyer/ }));
    await userEvent.click(screen.getByRole("button", { name: "Book appointment" }));
    expect(onSubmit).toHaveBeenCalledWith({ doctorId: "d1" }, expect.anything());
  });
});
