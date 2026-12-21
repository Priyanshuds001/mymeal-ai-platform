import { requireCustomer } from "@/lib/auth/current-user";
import { PersonForm } from "@/components/onboarding/person-form";
import { savePerson } from "../../actions";

export default async function Page() {
  await requireCustomer();
  return <PersonForm action={savePerson.bind(null, undefined)} initial={{ values: {}, errors: {} }} />;
}
