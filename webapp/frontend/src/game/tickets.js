import ticket1 from "../assets/tickets/ticket_1.JPG";
import ticket2 from "../assets/tickets/ticket_2.JPG";
import ticket3 from "../assets/tickets/ticket_3.JPG";

// The images are the only ticket data kept in the front: the rest comes from the catalog
const IMAGES = { "etoile-filante": ticket1, "diamant-rouge": ticket2, royale: ticket3 };

export const imageOf = (ticket) => IMAGES[ticket?.id] ?? ticket1;
