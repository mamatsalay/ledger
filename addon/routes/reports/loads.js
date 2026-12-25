import Route from '@ember/routing/route';
import { presetRange } from '../../utils/statement-period';

export default class ReportsLoadsRoute extends Route {
    setupController(controller, model) {
        super.setupController(controller, model);
        if (controller.range) {
            controller.reload();
        } else {
            controller.choosePeriod('this-month', presetRange('this-month'));
        }
    }
}
