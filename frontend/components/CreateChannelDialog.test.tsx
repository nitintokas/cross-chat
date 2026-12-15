import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api";
import { CreateChannelDialog } from "./CreateChannelDialog";

function setup(onCreate = vi.fn().mockResolvedValue(undefined)) {
  const onClose = vi.fn();
  render(<CreateChannelDialog onCreate={onCreate} onClose={onClose} />);
  return { onCreate, onClose };
}

describe("CreateChannelDialog", () => {
  it("creates a channel with the trimmed name and closes", async () => {
    const { onCreate, onClose } = setup();
    await userEvent.type(screen.getByLabelText(/channel name/i), "  design  ");
    await userEvent.click(screen.getByRole("button", { name: /^create$/i }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onCreate).toHaveBeenCalledWith("design");
  });

  it("rejects an empty name without calling the server", async () => {
    const { onCreate } = setup();
    await userEvent.click(screen.getByRole("button", { name: /^create$/i }));
    expect(await screen.findByText(/enter a channel name/i)).toBeInTheDocument();
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("rejects names longer than 80 characters", async () => {
    const { onCreate } = setup();
    await userEvent.type(screen.getByLabelText(/channel name/i), "x".repeat(81));
    await userEvent.click(screen.getByRole("button", { name: /^create$/i }));
    expect(await screen.findByText(/80 characters or fewer/i)).toBeInTheDocument();
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("shows the server error and stays open", async () => {
    const onCreate = vi.fn().mockRejectedValue(new ApiError(409, "Channel name is already taken"));
    const { onClose } = setup(onCreate);
    await userEvent.type(screen.getByLabelText(/channel name/i), "general");
    await userEvent.click(screen.getByRole("button", { name: /^create$/i }));
    expect(await screen.findByText("Channel name is already taken")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes with Escape and with Cancel", async () => {
    const { onClose } = setup();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
