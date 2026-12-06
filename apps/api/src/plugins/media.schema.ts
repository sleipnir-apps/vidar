import { errorResponse } from "../lib/swagger/components";

// GET /media/{path}
export const mediaFileRouteSchema = {
  tags: ["Médias"],
  summary: "Télécharger un média du catalogue",
  description:
    "Sert une illustration ou un GIF du catalogue depuis le volume média. " +
    "Authentification obligatoire (`Bearer` token) : l'app envoie l'en-tête `Authorization` " +
    "sur ses requêtes d'images. Les fichiers sont immuables, donc servis avec un `ETag` et un " +
    "`Cache-Control` long ; un `If-None-Match` identique renvoie 304. 404 si le fichier n'existe pas.",
  security: [{ bearerAuth: [] }],
  params: {
    type: "object",
    required: ["*"],
    properties: {
      "*": {
        type: "string",
        description: "Chemin relatif du média, tel que renvoyé dans `image` ou `gifUrl`.",
        example: "videos/0001-abc.gif",
      },
    },
  },
  response: {
    200: {
      description: "Contenu binaire du média (`image/jpeg`, `image/gif`, `image/png`…).",
      type: "string",
      format: "binary",
    },
    304: {
      description:
        "Le client possède déjà la version courante (`If-None-Match` correspondant à l'ETag).",
      type: "null",
    },
    401: errorResponse("Jeton d'accès manquant ou invalide."),
    404: errorResponse("Média introuvable."),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;
