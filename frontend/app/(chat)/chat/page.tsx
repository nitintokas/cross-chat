import { MessagesSquare } from "lucide-react";

export default function ChatHome() {
  return (
    <div className="grid flex-1 place-items-center px-6 text-center">
      <div className="max-w-sm">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-indigo-100 text-indigo-600">
          <MessagesSquare className="size-7" aria-hidden />
        </span>
        <h1 className="mt-4 text-xl font-semibold text-slate-900">Pick a conversation</h1>
        <p className="mt-2 text-sm text-slate-600">
          Choose a channel on the left, start a direct message, or create a new channel to get going.
        </p>
      </div>
    </div>
  );
}
