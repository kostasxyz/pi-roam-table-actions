import { defineFacet } from "@earendil-works/pi-roam/v1";
import { Components, componentOf } from "@earendil-works/pi-roam/v1/web";
import { AnswerFoot } from "@earendil-works/pi-roam/v1/web/transcript";
import { TableFoot } from "./actions.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(AnswerFoot, TableFoot, { replaces: true })]);
});
