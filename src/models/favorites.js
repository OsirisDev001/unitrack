export const favId = (who) => `${who.kind}:${who.id}`;
export const favToWho = (f) => ({ kind: f.kind, id: f.refId, title: f.title, sub: f.sub });
