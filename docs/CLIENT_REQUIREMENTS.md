# Client requirements captured from KP.zip

This document records the workflow visible in the supplied client conversation screenshots. It does not invent historical TS data; no source workbook was supplied.

## Users and access

- One portal URL is shared by six SDNs and the Division Admin.
- Staff authenticate using an approved MGVCL office email address.
- Multiple staff email identities may be assigned to one SDN.
- Division Admin can grant, reassign, re-enable and revoke SDN access.
- Division Admin sees all SDN detail. SDN Staff see TS details for their assigned SDN only.
- SDN Staff may see other SDNs only in cumulative aggregate summaries.

## TS registration

- Required data: SDN, TS number, TS date, amount in rupees and RDSS project.
- A TS may link to multiple project components.
- TC Capacity is retained as the entered text (for example, a range); cumulative capacity uses its upper numeric value.
- A TS may include multiple feeder names and multiple work-line names.
- Material categories: HT Overhead Conductor, DODP, HT ABC, LT ABC Conversion and LT Line New/Augmentation.
- DODP is measured in Nos. Other line material quantities are normalized to km.
- Metres are converted to km (750 m becomes 0.750 km) while original input quantity and unit are retained.
- TS number uniqueness is per SDN after normalization.
- Staff review the form before Confirm & Save. After saving, SDN Staff cannot edit or delete the confirmed record.
- Division Admin corrections and deletions require a reason and an audit entry. Deletion is soft deletion.

## Dashboard and cumulative reports

- Cumulative periods: Day, Week, Month and All Time.
- Reporting period boundaries use India Standard Time. Week is Monday through Sunday.
- Division summary includes SDN-wise TS count and amount, feeder/work-line counts and material totals.
- Project Component Summary includes SDN-wise TS count, linked TS amount and work-line count, followed by a Division Total for each component. A TS attached to more than one component counts once under each selected component. Its full TS amount is shown under every linked component (it is not split or allocated), so component linked-amount totals are not additive as a unique division total. Use SDN TS Amount for the unique division-wide TS amount. Work-line count includes `WORK_LINE` entries only, not feeders.
- The dashboard refreshes automatically.
- Export workbook sheets: TS Register, SDN TS Amount, SDN Material and Project Components.
- Division Admin exports all SDNs' TS Register, division-wide SDN TS Amount and SDN Material summaries, plus Project Components rows for every SDN and Division Totals.
- SDN Staff exports the same four standard worksheets but every worksheet is restricted to their assigned SDN; no other SDN detail or Division Totals are included.
- Portal interface languages: English (default), Hindi and Gujarati. Language preference is saved per account. Excel sheet names, headings and notes remain English.

## Attachments

- TS copies can be uploaded from a phone or computer.
- Current staging implementation accepts PDF/JPG/PNG files up to 4 MB and stores bytes against the TS record.

## Historical data

The supplied KP.zip contains conversation screenshots, not the original workbook. No historic TS records have been imported. Existing live register starts empty until genuine records are entered or a source workbook is supplied and its migration rules are approved.
