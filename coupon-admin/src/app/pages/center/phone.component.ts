import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
} from "@angular/core";
import {
  Campaign,
  allowsIssue,
  CenterConfig,
  Placement,
  Versions,
} from "../../core/operations.model";
import { Coupon, couponValue, relativeDate } from "../../core/coupon.model";

@Component({
  selector: "app-phone",
  templateUrl: "./phone.component.html",
  styleUrls: ["./phone.component.scss"],
})
export class PhoneComponent implements OnChanges {
  // @Input 只接收显示所需的数据。@Output 把用户的领取意图交给父组件发请求。
  @Input() campaigns!: Map<string, Campaign>;
  @Input() config!: CenterConfig;
  @Input() coupons!: Map<string, Coupon>;
  @Input() live = false;
  @Input() counts: Versions["counts"] = {};
  @Input() busy = false;
  @Output() claim = new EventEmitter<{ userId: string; couponId: string }>();
  people = [
    { id: "U10001", label: "新規ユーザー", group: "new" },
    { id: "U10002", label: "会員", group: "member" },
    { id: "U10003", label: "一般ユーザー", group: "regular" },
  ];
  who = this.people[0];
  category = "すべて";
  value = couponValue;
  ngOnChanges() {
    if (!this.config.categories.includes(this.category))
      this.category = "すべて";
  }
  // 只在已发布模式判断已领次数，草稿中的数据不参与发放。
  limited(item: Placement) {
    const count = this.counts[this.who.id + "-" + item.couponId];
    return (
      this.live &&
      !!count &&
      (count.total >= item.limit || count.daily >= item.daily)
    );
  }
  get visible(): Placement[] {
    const today = relativeDate(0);
    return this.config.items.filter(
      (i) =>
        i.online &&
        i.start <= today &&
        today <= i.end &&
        this.coupons.get(i.couponId)?.status === "active" &&
        // 活动人群和投放位人群取交集，服务端还会独立验证。
        allowsIssue(
          this.campaigns.get(this.coupons.get(i.couponId)!.campaignId),
          "クーポンセンター",
          this.who.group,
        ) &&
        (this.category === "すべて" || this.category === i.category) &&
        (i.scope === "all" || i.scope === this.who.group),
    );
  }
}
