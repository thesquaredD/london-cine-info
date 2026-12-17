import { canonicalRedirect } from "../server/canonical-host";

export const onRequest: PagesFunction = ({ request, next }) => canonicalRedirect(request) ?? next();
