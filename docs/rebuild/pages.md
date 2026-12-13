# Every page of needpedia.org, and how far NP Light has got

One line per page of the old site (needpedia.org, Ruby on Rails, github.com/Queuevius/Needpedia).
People read this list on GitHub; `node tools/rebuild.ts` reads it too, so keep each line's shape.
Building your own copy? `node tools/rebuild.ts fresh --to my-pages.md` makes a copy of this list
with every page set back to "to do". See docs/automate-your-rebuild.md.

Each page is one line, its parts split by | marks, in this order:

- Page: a short name, the old view file without its folder and ending (posts/show is
  app/views/posts/show.html.erb). Admin lists that the old site drew with the Administrate gem
  have no view file; they are named after their dashboard (dashboards/group is
  app/dashboards/group_dashboard.rb).
- Old address: the address on needpedia.org. `:id` stands for a number.
- Status: `done` (built, a journey proves it, and the old address opens it), `partly` (built,
  something in Notes is missing), `look over` (an AI built it; a person has not checked it yet),
  `to do`, `ask first` (the owner wants to be asked before it is built), `not needed`.
- NP Light: this copy's own address for the page.
- Journey: the test in journeys/ that presses its buttons (journeys/NAME.test.ts).

An empty part is a - mark. Areas are in the order the next page is picked from; inside an
area, top to bottom.

## Wiki posts

- posts/show | /posts/:id | done | /posts/:id | problem-page | Subject, Problem, Idea, Layer pages
- posts/new | /posts/new | done | /posts/new | post-form | -
- posts/edit | /posts/:id/edit | done | /posts/:id/edit | post-form | -
- posts/index | /tags/:tag | done | /posts?tag=NAME | tag-page | Also the /posts page; tag links still say /posts?tag=
- posts/search_result | /posts/search_result | done | /posts?q=WORDS | problem-page | -
- posts/have | /posts/have | done | /posts/have | have-want | -
- posts/want | /posts/want | done | /posts/want | have-want | -
- posts/geo_maxing_posts | /posts/geo_maxing_posts | done | /posts/geo_maxing_posts | map | -
- posts/map | /posts/:id/map | done | /posts/:id/map | map | -
- posts/layers | /posts/:id/layers | done | /posts/:id | layers | Opens the post, whose Layers menu lists its layers (Tony's choice)
- posts/problems | /posts/:id/problems | done | /posts/:id/problems | problem-page | Sends to Search, as the old site did
- posts/ideas | /posts/:id/ideas | done | /posts/:id/ideas | problem-page | Sends to Search, as the old site did
- posts/all_areas | /posts/all_areas | done | /posts/all_areas | all-lists | Not linked from any page on the old site either
- posts/all_problems | /posts/all_problems | done | /posts/all_problems | all-lists | Not linked from any page on the old site either
- posts/all_ideas | /posts/all_ideas | done | /posts/all_ideas | all-lists | Not linked from any page on the old site either
- posts/all_layers | /posts/all_layers | done | /posts/all_layers | all-lists | Not linked from any page on the old site either
- comments/new | /posts/:id/comments/new | not needed | - | - | The old page is empty; the comment box on a post is done
- post_tokens/note | /post_tokens/note | done | /tokens/:id | token-old-addresses | Opened with ?id= the token
- post_tokens/debate | /post_tokens/debate | done | /tokens/:id | token-old-addresses | Opened with ?id= the token
- post_tokens/question | /post_tokens/question | done | /tokens/:id | token-old-addresses | Opened with ?id= the token
- share/create | /shares | not needed | - | - | The old site never shows it: Share goes back to the post
- nuclear_note/index | /nuclear_note | done | /site-pages/nuclear-note | site-extras | -

## People and profiles

- profile/wall | /wall | done | /posts/wall | wall | -
- profile/feed | /feed | done | /posts/feed | wall | -
- profile/about | /about | done | /accounts/about | about-page | -
- profile/pictures | /pictures | done | /accounts/pictures | person-pages | Also /add_pictures
- profile/friends | /friends | done | /messages/friends | friends-and-messages | -
- profile/friend_request | /friend_request | done | /messages/requests | friends-and-messages | -
- profile/impacts | /impacts | done | /impacts | person-pages | -
- profile/tracking | /tracking | done | /notifications/tracking | person-pages | -
- profile/tutorials | /user_tutorials | done | /onboarding/tutorials | tutorials | -
- profile/note_tokens | /note_tokens | done | /tokens/dropped/note | person-pages | -
- profile/question_tokens | /question_tokens | done | /tokens/dropped/question | person-pages | -
- profile/debate_tokens | /debate_tokens | done | /tokens/dropped/debate | person-pages | -
- profile/search_results | /search_results | done | /messages/search-results | friend-pages | -
- profile/my_connections | /connections | done | /messages/connections | friend-pages | Its search box leads to Not Found, as on the old site
- connection_requests/index | /connection_requests | done | /messages/connection-requests | friend-pages | -
- connection_requests/new | /connection_requests/new | done | /messages/add | friend-pages | -
- activities/index | /activities | done | /posts/activities | activities-and-my-gigs | Built as its code meant (the old page errors); heading Recent

## Messages, groups, notifications

- conversations/index | /conversations | done | /messages | friends-and-messages | -
- conversations/show | /conversations/:id | done | /messages/c/:id | friends-and-messages | -
- groups/index | /groups | done | /groups | groups-list | -
- groups/show | /groups/:id | done | /groups/:id | group-page | Redone on purpose (owner's choice, LNP9)
- groups/new | /groups/new | done | /groups/new | group-page | -
- groups/edit | /groups/:id/edit | done | /groups/:id/edit | group-page | -
- groups/group_notifications | /groups/:id/group_notifications | done | /groups/:id/notifications | group-page | -
- notifications/index | /notifications | done | /notifications | comments-and-admin-posts | -
- announcements/index | /announcements | done | /notifications/announcements | site-extras | No read mark kept (the old one showed nowhere)
- federated_posts/index | /federated_inbox | done | /fediverse/inbox | site-extras | Recent Notifications stays empty here
- home/fediverse_feed | /fediverse/feed | done | /fediverse/feed | fediverse-feed | -
- remote_follows/new | /fediverse | done | /fediverse | fediverse-follow | -

## Time bank and tasks

- home/time_bank | /time_bank | done | /bartering | time-gigs | -
- gigs/index | /gigs | done | /bartering/gigs | time-gigs | -
- gigs/new | /gigs/new | done | /bartering/gigs/new | time-gigs | -
- gigs/show | /gigs/:id | done | /bartering/gigs/:id | time-gigs | -
- gigs/edit | /gigs/:id/edit | done | /bartering/gigs/:id/edit | time-gigs | -
- gigs/search | /gigs/search | done | /bartering/search | time-gigs | -
- gigs/search_result | /gigs/search_result | done | /bartering/search-results | time-gigs | -
- transactions/award | /transactions/award?gig_id=:id | done | /bartering/gigs/:id/award | time-gigs | Old address answered (LNP17)
- gigs/my_accepted | /gigs/my_accepted | done | /bartering/gigs/my-accepted | activities-and-my-gigs | Built as its code meant (the old page errors)
- tasks/show | /tasks/:id | done | /task-cards/:id | group-page | -
- tasks/edit | /tasks/:id/edit | done | /task-cards/:id/edit | group-page | -
- tasks/new | /tasks/new?group=:id | done | /task-cards/new | front-page | Also the Create New Task pop-up on the group page

## Site pages

- home/index | / | done | /site-pages/home | front-page | No admin notices on it (this copy's notices have no audience)
- home/chatbot | /ai | done | /assistants | ai-helper | -
- feedbacks/new | /feedbacks/new | done | /survey | site-extras | -
- home/about_us | /about_us | done | /site-pages/about | site-pages | Pictures put in place by tools/site-pictures.ts
- home/contact_us | /contact_us | done | /site-pages/contact | site-pages | -
- home/faq | /faq | done | /site-pages/faq | faqs | Questions open and close with the browser's own fold-out
- home/privacy | /privacy | done | /site-pages/privacy | site-pages | -
- home/terms | /terms | done | /site-pages/terms | site-pages | -
- home/careers | /careers | done | /site-pages/careers | site-pages | No VolunteerMatch logo
- home/chat | /chat | done | /messages/find-friend | friend-pages | -

## Sign-in and accounts

- devise/sessions/new | /users/sign_in | done | /accounts/sign-in | sign-in | -
- devise/registrations/new | /users/sign_up | done | /accounts/sign-up | sign-in | -
- devise/registrations/edit | /users/edit | done | /notifications/settings | settings | Built better on purpose (owner's choice)
- devise/passwords/new | /users/password/new | done | /accounts/password/new | emails | -
- devise/passwords/edit | /users/password/edit | done | /accounts/password/edit | emails | -
- devise/confirmations/new | /users/confirmation/new | not needed | - | - | NP Light lets new people in at once (LNP14)
- devise/unlocks/new | /users/unlock/new | done | /accounts/unlock/new | sign-in-pages | Five wrong passwords lock an account for an hour
- devise/invitations/new | /users/invitation/new | not needed | - | - | The old site showed users/invitations/new instead
- devise/invitations/edit | /users/invitation/accept | not needed | - | - | The old site showed users/invitations/edit instead
- users/invitations/new | /users/invitation/new | done | /accounts/invitation/new | sign-in-pages | Only for people with the old Invite Friend switch on
- users/invitations/edit | /users/invitation/accept | done | /accounts/invitation/accept | sign-in-pages | Set your password, from the invitation email
- profile/otp | /otp | not needed | - | - | Two-step sign-in; not needed (owner's choice, LNP15)
- users/show_otp | /users/otp | not needed | - | - | Two-step sign-in; not needed (owner's choice, LNP15)
- otp_verifications/new | /otp_verifications/new | not needed | - | - | Two-step sign-in; not needed (owner's choice, LNP15)

## Admin Area

- admin/flags/index | /admin/flags | done | /admin/flags | admin-flags | -
- admin/deletion_requests/index | /admin/deletion_requests | done | /admin/deletion_requests | admin-flags | -
- admin/posts/index | /admin/posts | done | /admin/posts | comments-and-admin-posts | -
- admin/posts/show | /admin/posts/:id | done | /admin/posts/:id | comments-and-admin-posts | -
- admin/users/index | /admin/users | done | /admin/users | master-admin-users-index | -
- admin/users/show | /admin/users/:id | done | /admin/users/:id | admin-users-show | -
- admin/users/new | /admin/users/new | done | /admin/users/new | admin-users-new-edit | -
- admin/users/edit | /admin/users/:id/edit | done | /admin/users/:id/edit | admin-users-new-edit | Email, password only on New; no Approved or Confirmed
- admin/users/user_history | /admin/users/:id/user_history | done | /admin/users/:id/user_history | admin-users-user-history | -
- admin/deletions/show | /admin/deletions/:id | done | /admin/deletions/:id | admin-deletions-show | -
- admin/feedbacks/index | /admin/feedbacks | done | /admin/feedback | admin-feedbacks-index | -
- admin/answers/index | /admin/answers | done | /admin/answers | admin-answers-index | -
- admin/answers/show | /admin/answers/:id | done | /admin/answers/:id | admin-answers-show | -
- admin/blocked_ips/index | /admin/blocked_ips | done | /admin/blocked_ips | admin-blocked-ips-index | -
- admin/blocked_ips/show | /admin/blocked_ips/:id | done | /admin/blocked_ips/:id | admin-blocked-ips-show | -
- admin/blocked_ips/new | /admin/blocked_ips/new | done | /admin/blocked_ips/new | admin-blocked-ips-index | -
- admin/blocked_ips/edit | /admin/blocked_ips/:id/edit | done | /admin/blocked_ips/:id/edit | admin-blocked-ips-edit | -
- dashboards/comment | /admin/comments | done | /admin/comments | admin-dashboards-more | -
- dashboards/gig | /admin/gigs | done | /admin/gigs | admin-dashboards-more | -
- dashboards/group | /admin/groups | done | /admin/groups | admin-dashboards-more | No Destroy (it would leave the group's posts behind)
- dashboards/banned_term | /admin/banned_terms | done | /moderation/words | admin-dashboards-more | This copy's own Banned Terms list, add and remove
- dashboards/notification | /admin/notifications | done | /admin/notifications | admin-dashboards-more | No Actor column (this copy keeps the text only)
- dashboards/post_version | /admin/post_versions | done | /admin/post_versions | admin-dashboards-more | -
- dashboards/post_token | /admin/post_tokens | done | /admin/post_tokens | admin-dashboards-more | -
- dashboards/token_ans_debate | /admin/token_ans_debates | done | /admin/token_ans_debates | dashboards-token-ans-debate | -
- dashboards/connection | /admin/connections | done | /admin/connections | admin-dashboards-more | -
- dashboards/user_gig | /admin/user_gigs | done | /admin/user_gigs | dashboards-user-gig | -
- dashboards/invitation | /admin/invitations | done | /admin/invitations | dashboards-invitation | -
- dashboards/membership | /admin/membership | done | /admin/membership | admin-dashboards-more | The old address pointed at a missing controller
- dashboards/request | /admin/request | done | /admin/request | admin-dashboards-more | The old address pointed at a missing controller
- dashboards/button_image | /admin/button_images | done | /admin/button-images | dashboards-button-image | -
- dashboards/email_template | /admin/email_templates | done | /admin/email_templates | dashboards-email-template | -

## Master Admin Area

- master_admin/application/_navigation | /master_admin | done | /admin/master | master-admin-area | Laid out like the Admin Area (Tony), not opening on Users
- dashboards/admin_history | /master_admin/admin_histories | done | /admin/admin-histories | master-admin-area | Old and NP Light records together
- master_admin/chat_threads/index | /master_admin/chat_threads | done | /assistants/admin | ai-helper | -
- master_admin/chat_threads/show | /master_admin/chat_threads/:id | done | /assistants/admin/:id | ai-helper | -
- dashboards/ai_prompt | /master_admin/ai_prompts | done | /assistants/prompts | ai-helper | -
- master_admin/ai_prompts/show | /master_admin/ai_prompts/:id | done | /assistants/prompts/:id | ai-helper | -
- dashboards/tutorial | /master_admin/tutorials | done | /onboarding/admin | tutorials | -
- master_admin/users/index | /master_admin/users | done | /admin/users | master-admin-users-index | -
- master_admin/users/show | /master_admin/users/:id | done | /admin/users/:id | admin-users-show | Shows Admin History
- master_admin/posts/index | /master_admin/posts | done | /admin/master-posts | master-admin-posts-index | -
- master_admin/flags/index | /master_admin/flags | done | /admin/master-flags | master-admin-flags-index | -
- master_admin/feedbacks/index | /master_admin/feedbacks | done | /admin/feedback | admin-feedbacks-index | same page as admin/feedbacks/index
- master_admin/answers/index | /master_admin/answers | done | /admin/answers | admin-answers-index | same page as admin/answers/index
- master_admin/answers/show | /master_admin/answers/:id | done | /admin/answers/:id | admin-answers-show | -
- master_admin/guests/index | /master_admin/guests | done | /admin/master-guests | master-admin-guests-index | -
- master_admin/guests/show | /master_admin/guests/:id | done | /admin/master-guests/:id | admin-dashboards-more | Old numbered addresses don't open
- master_admin/questionnaires/show | /master_admin/questionnaires/:id | done | /admin/questionnaires/:id | master-admin-questionnaires-show | -
- master_admin/admin_histories/show | /master_admin/admin_histories/:id | done | /admin/admin-histories/:id | master-admin-admin-histories-show | -
- master_admin/user_ai_histories/show | /master_admin/user_ai_histories/show | done | /assistants/ai-histories | master-admin-user-ai-histories-show | -
- master_admin/user_assistant_documents/show | /master_admin/user_assistant_documents/:id | done | /admin/user-documents/:id | admin-dashboards-more | -
- master_admin/webhooks/index | /master_admin/webhooks | done | /admin/webhooks | master-admin-webhooks-index | -
- dashboards/impact | /master_admin/impacts | done | /admin/impacts | dashboards-impact | -
- dashboards/question | /master_admin/questions | done | /admin/questions | dashboards-question | -
- dashboards/questionnaire | /master_admin/questionnaires | done | /admin/questionnaires | admin-dashboards-more | No New form or Active column
- dashboards/faq | /master_admin/faqs | done | /site-pages/admin | faqs | No Show page (Edit shows it all)
- dashboards/how_to | /master_admin/how_tos | done | /admin/how-tos | dashboards-how-to | -
- dashboards/home_video | /master_admin/home_videos | done | /admin/home_videos | dashboards-home-video | -
- dashboards/announcement | /master_admin/announcements | done | /admin/announcements | dashboards-announcement | -
- dashboards/admin_notification | /master_admin/admin_notifications | done | /admin/admin_notifications | dashboards-admin-notification | -
- dashboards/admin_notice | /master_admin/admin_notices | done | /admin/notices | dashboards-admin-notice | -
- dashboards/preformatted_message | /master_admin/preformatted_messages | done | /admin/preformatted-messages | dashboards-preformatted-message | -
- dashboards/setting | /master_admin/settings | done | /admin/settings | dashboards-setting | -
- dashboards/deletion | /master_admin/deletions | done | /admin/deletions | dashboards-deletion | -
- dashboards/webhook_configuration | /master_admin/webhook_configurations | done | /admin/webhook_configurations | dashboards-webhook-configuration | -
- dashboards/user_assistant_document | /master_admin/user_assistant_documents | done | /admin/user-documents | dashboards-user-assistant-document | -
- dashboards/like | /admin/likes | not needed | - | - | Taken out of the old site's addresses
- dashboards/service | /admin/services | not needed | - | - | Taken out of the old site's addresses
