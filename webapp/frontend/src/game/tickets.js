import ticket1 from "../assets/tickets/ticket_1.JPG";
import ticket2 from "../assets/tickets/ticket_2.JPG";
import ticket3 from "../assets/tickets/ticket_3.JPG";
import ticket4 from "../assets/tickets/ticket_4.jpg";
import ticket5 from "../assets/tickets/ticket_5.jpg";

// The images are the only ticket data kept in the front: the rest comes from the catalog
const IMAGES = {
	"etoile-filante": ticket1,
	"diamant-rouge": ticket2,
	royale: ticket3,
	"eclipse-solaire": ticket4,
	"legende-astrale": ticket5
};

export const imageOf = (ticket) => IMAGES[ticket?.id] ?? ticket1;
