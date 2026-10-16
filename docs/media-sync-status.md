# Media sync status and meeting bindings

Deploy Bot collection status, the exact Gateway GET route and Operations' Admin
meeting binding projection before this UI. Older/malformed meeting projections
remain unavailable for changes instead of being treated as unbound. Valid rows
remain usable. The installed Operations client already transports additive JSON;
the bounded local projection parser accepts only string collection IDs until the
published generated client includes AdminMeetingList.

The status card starts with a rolling 24-hour receipt window and bounded 25-row
pages. Counts describe unique received sources, not LINE batch sizes. First-page
polling backs off from five to sixty seconds and pauses while the document is
hidden; pagination holds its exact window and stops polling. Refresh starts over.
Abort and component scope protect collection/account transitions; unavailable
responses clear old status. There is no per-file LINE notification or retry action
in this read-only slice.

Meeting selection uses one authorized list projection, plus organization options
for scoped managers. It no longer fetches every archived meeting detail. Mutations
still read the selected meeting immediately before saving, recheck local scope,
preserve other collection IDs and send its fresh optimistic version. The API
remains the authority. A partial/older projection disables only unavailable rows.
