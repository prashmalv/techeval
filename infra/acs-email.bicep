// Azure Communication Services Email for TechEval: a no-reply sender on an
// Azure-managed domain. No DNS records and no mailbox credentials needed; the
// trade-off is a generated sender address (DoNotReply@<guid>.azurecomm.net).
// A custom domain (e.g. rightleft.ai) can be verified here later without any
// application change — only MAIL_FROM moves.
//
//   az deployment group create -g rlaitecheval-rg -f infra/acs-email.bicep

param namePrefix string = 'rlaitecheval'

@description('Where ACS stores email data at rest.')
param dataLocation string = 'India'

resource emailService 'Microsoft.Communication/emailServices@2023-04-01' = {
  name: '${namePrefix}-email'
  location: 'global'
  properties: { dataLocation: dataLocation }
}

resource emailDomain 'Microsoft.Communication/emailServices/domains@2023-04-01' = {
  parent: emailService
  name: 'AzureManagedDomain'
  location: 'global'
  properties: {
    domainManagement: 'AzureManaged'
    userEngagementTracking: 'Disabled'
  }
}

resource comms 'Microsoft.Communication/communicationServices@2023-04-01' = {
  name: '${namePrefix}-acs'
  location: 'global'
  properties: {
    dataLocation: dataLocation
    linkedDomains: [ emailDomain.id ]
  }
}

output acsEndpoint string = 'https://${comms.properties.hostName}'
output senderDomain string = emailDomain.properties.fromSenderDomain
output acsName string = comms.name
