import { PersonForm } from "@/components/onboarding/person-form";
import { savePerson } from "../../actions";

export default function Page() {
  return <PersonForm action={savePerson.bind(null, undefined)} initial={{ values: {}, errors: {} }} />;
}
