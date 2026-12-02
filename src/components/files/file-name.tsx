const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
const LTR = /[A-Za-zÀ-ɏ]/;

/**
 * A file name that reads correctly in any page direction: the whole name takes the direction of its own
 * first strong letter, and the extension is a separate left-to-right run that always follows the name.
 */
export function FileName({ name, className }: { name: string; className?: string }) {
  const m = name.match(/^(.*?)(\.[A-Za-z0-9]{1,8})$/);
  const first = [...name].find((c) => RTL.test(c) || LTR.test(c)) ?? "a";
  const dir = RTL.test(first) ? "rtl" : "ltr";
  if (!m) return <bdi dir={dir} className={className}>{name}</bdi>;
  return (
    <bdi dir={dir} className={className}>
      {m[1]}<bdi dir="ltr">{m[2]}</bdi>
    </bdi>
  );
}
