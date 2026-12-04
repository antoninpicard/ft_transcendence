import i18n from "../i18n.js";
import ticket1 from "../assets/tickets/ticket_1.JPG";
import ticket2 from "../assets/tickets/ticket_2.JPG";
import ticket3 from "../assets/tickets/ticket_3.JPG";
import ticket4 from "../assets/tickets/ticket_4.jpg";
import ticket5 from "../assets/tickets/ticket_5.jpg";

// What the front keeps for each ticket of the catalog: its image, and the keys of its name and level
// in the translation files (game.tickets.<name>, game.levels.<level>). The rest comes from the API.
const TICKETS = {
	"etoile-filante": { image: ticket1, name: "shootingStar", level: "beginner" },
	"diamant-rouge": { image: ticket2, name: "redDiamond", level: "classic" },
	royale: { image: ticket3, name: "royale", level: "chaperoned" },
	"eclipse-solaire": { image: ticket4, name: "solarEclipse", level: "expert" },
	"legende-astrale": { image: ticket5, name: "astralLegend", level: "legendary" }
};

export const imageOf = (ticket) => TICKETS[ticket?.id]?.image ?? ticket1;

// Name of a ticket in the current language; a ticket unknown to the front keeps the name sent by the API
export function ticketName(ticket)
{
	const known = TICKETS[ticket?.id];
	if (!known)
		return ticket?.name ?? "";
	return i18n.global.t("game.tickets." + known.name);
}

// Level of a ticket in the current language; an unknown ticket keeps the level sent by the API
export function levelName(ticket)
{
	const known = TICKETS[ticket?.id];
	if (!known)
		return ticket?.level ?? "";
	return i18n.global.t("game.levels." + known.level);
}
