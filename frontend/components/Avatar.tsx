const PALETTE = [
  "bg-indigo-500",
  "bg-emerald-500",
  "bg-rose-500",
  "bg-amber-500",
  "bg-sky-500",
  "bg-violet-500",
  "bg-teal-500",
  "bg-fuchsia-500",
];

function avatarColor(username: string): string {
  let hash = 0;
  for (const char of username) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

const SIZES = { sm: "size-6 text-[11px]", md: "size-9 text-sm", lg: "size-10 text-base" };

export function Avatar({ username, size = "md" }: { username: string; size?: keyof typeof SIZES }) {
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-lg font-semibold text-white ${SIZES[size]} ${avatarColor(username)}`}
    >
      {username.slice(0, 1).toUpperCase()}
    </span>
  );
}
