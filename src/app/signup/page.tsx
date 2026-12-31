import { redirect } from "next/navigation";

/** The site doesn't offer sign-up. Old links still land somewhere useful. */
export default function Signup() {
  redirect("/login");
}
