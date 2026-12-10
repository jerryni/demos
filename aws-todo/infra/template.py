"""Reproducible CloudFormation. Inline compressed code avoids an artifact bucket."""


def ref(name):
    return {"Ref": name}


def sub(value):
    return {"Fn::Sub": value}


def att(name, attribute="Arn"):
    return {"Fn::GetAtt": [name, attribute]}


def resource(kind, properties, why, must=None, **extra):
    return {
        "Type": kind,
        "Metadata": {"com.aws.cloudformation.Context": {"why": why, "must": must or []}},
        "Properties": properties,
        **extra,
    }


def policy(statements):
    return {"Version": "2012-10-17", "Statement": statements}


def allow(actions, target, **extra):
    return {"Effect": "Allow", "Action": actions, "Resource": target, **extra}


def role(service, statements):
    return {
        "AssumeRolePolicyDocument": policy(
            [{"Effect": "Allow", "Principal": {"Service": service}, "Action": "sts:AssumeRole"}]
        ),
        "Policies": [
            {"PolicyName": "ApplicationPermissions", "PolicyDocument": policy(statements)}
        ],
    }


def template(app_code, guard_code):
    resources = {}
    resources["Tasks"] = resource(
        "AWS::DynamoDB::Table",
        {
            "TableName": sub("${AWS::StackName}-tasks"),
            "BillingMode": "PROVISIONED",
            "AttributeDefinitions": [
                {"AttributeName": "pk", "AttributeType": "S"},
                {"AttributeName": "sk", "AttributeType": "S"},
            ],
            "KeySchema": [
                {"AttributeName": "pk", "KeyType": "HASH"},
                {"AttributeName": "sk", "KeyType": "RANGE"},
            ],
            "ProvisionedThroughput": {"ReadCapacityUnits": 2, "WriteCapacityUnits": 2},
            "TimeToLiveSpecification": {"AttributeName": "expiresAt", "Enabled": True},
            "Tags": [{"Key": "Application", "Value": ref("AWS::StackName")}],
        },
        "Personal tasks and expiring usage counters; default AWS-owned encryption has no KMS fee.",
        [
            "Keep provisioned capacity within shared free allowance.",
            "Retain user data on deletion or replacement.",
        ],
        DeletionPolicy="Retain",
        UpdateReplacePolicy="Retain",
    )
    resources["Users"] = resource(
        "AWS::Cognito::UserPool",
        {
            "UserPoolName": sub("${AWS::StackName}-users"),
            "UserPoolTier": "LITE",
            "AdminCreateUserConfig": {"AllowAdminCreateUserOnly": True},
            "UsernameConfiguration": {"CaseSensitive": True},
            "Policies": {
                "PasswordPolicy": {
                    "MinimumLength": 12,
                    "RequireLowercase": True,
                    "RequireUppercase": True,
                    "RequireNumbers": True,
                    "RequireSymbols": True,
                    "TemporaryPasswordValidityDays": 7,
                }
            },
            "AccountRecoverySetting": {
                "RecoveryMechanisms": [{"Name": "admin_only", "Priority": 1}]
            },
            "MfaConfiguration": "OFF",
        },
        "Private password login without paid messaging or public registration.",
        ["No automatic signup or paid user-pool tier."],
    )
    resources["WebClient"] = resource(
        "AWS::Cognito::UserPoolClient",
        {
            "UserPoolId": ref("Users"),
            "ClientName": sub("${AWS::StackName}-web"),
            "GenerateSecret": False,
            "ExplicitAuthFlows": ["ALLOW_USER_PASSWORD_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"],
            "PreventUserExistenceErrors": "ENABLED",
            "EnableTokenRevocation": True,
            "AccessTokenValidity": 15,
            "IdTokenValidity": 15,
            "RefreshTokenValidity": 1,
            "TokenValidityUnits": {
                "AccessToken": "minutes",
                "IdToken": "minutes",
                "RefreshToken": "days",
            },
        },
        "Lite-compatible public browser client with short sessions and revocable refresh tokens.",
        ["Never add a client secret to browser code."],
    )
    resources["Identities"] = resource(
        "AWS::Cognito::IdentityPool",
        {
            "IdentityPoolName": sub("${AWS::StackName}-identities"),
            "AllowUnauthenticatedIdentities": False,
            "CognitoIdentityProviders": [
                {
                    "ClientId": ref("WebClient"),
                    "ProviderName": att("Users", "ProviderName"),
                    "ServerSideTokenCheck": True,
                }
            ],
        },
        "Temporary credentials allow signed Function URL requests without an extra API gateway.",
        ["Guest identities must remain disabled."],
    )
    for logical, suffix in [("AppLogs", "app"), ("GuardLogs", "guard")]:
        resources[logical] = resource(
            "AWS::Logs::LogGroup",
            {
                "LogGroupName": sub(f"/aws/lambda/${{AWS::StackName}}-{suffix}"),
                "RetentionInDays": 7,
            },
            "Short-lived operational logs with default encrypted storage.",
            ["Never log passwords, tokens, or task contents."],
        )
    resources["AppRole"] = resource(
        "AWS::IAM::Role",
        role(
            "lambda.amazonaws.com",
            [
                allow(
                    [
                        "dynamodb:GetItem",
                        "dynamodb:PutItem",
                        "dynamodb:UpdateItem",
                        "dynamodb:DeleteItem",
                        "dynamodb:Query",
                    ],
                    att("Tasks"),
                ),
                allow(["logs:CreateLogStream", "logs:PutLogEvents"], att("AppLogs")),
            ],
        ),
        "Only this table and log group are accessible to the application.",
    )
    resources["App"] = resource(
        "AWS::Lambda::Function",
        {
            "FunctionName": sub("${AWS::StackName}-app"),
            "Runtime": "python3.12",
            "Handler": "index.handler",
            "Architectures": ["arm64"],
            "Role": att("AppRole"),
            "MemorySize": 128,
            "Timeout": 10,
            "Code": {"ZipFile": app_code},
            "Environment": {
                "Variables": {
                    "TABLE_NAME": ref("Tasks"),
                    "USER_POOL_ID": ref("Users"),
                    "USER_POOL_CLIENT_ID": ref("WebClient"),
                    "IDENTITY_POOL_ID": ref("Identities"),
                    "DAILY_API_LIMIT": "500",
                    "WEB_ORIGIN": ref("WebOrigin"),
                }
            },
            "LoggingConfig": {"LogFormat": "Text"},
        },
        "Small synchronous handler serves static assets and private CRUD; scales to zero.",
        [
            "No provisioned concurrency, VPC, NAT, or paid extension.",
            "Project concurrency quota is 10; positive reservation is unavailable.",
        ],
        DependsOn=["AppLogs"],
    )
    resources["AppUrl"] = resource(
        "AWS::Lambda::Url",
        {
            "TargetFunctionArn": ref("App"),
            "AuthType": "AWS_IAM",
            "InvokeMode": "BUFFERED",
            "Cors": {
                "AllowOrigins": [ref("WebOrigin")],
                "AllowMethods": ["GET", "POST", "PATCH", "DELETE"],
                "AllowHeaders": [
                    "authorization",
                    "content-type",
                    "x-amz-date",
                    "x-amz-security-token",
                    "x-amz-content-sha256",
                    "x-app-access-token",
                ],
                "MaxAge": 600,
                "ExposeHeaders": ["X-Request-Id"],
            },
        },
        "HTTPS endpoint accepts only signed, authenticated requests; expose the API response request ID for log correlation.",
        ["Keep AWS_IAM authentication and exact frontend CORS origin."],
    )
    identity_role = role(
        "cognito-identity.amazonaws.com",
        [
            allow(
                "lambda:InvokeFunctionUrl",
                att("App"),
                Condition={"StringEquals": {"lambda:FunctionUrlAuthType": "AWS_IAM"}},
            ),
            allow(
                "lambda:InvokeFunction",
                att("App"),
                Condition={"Bool": {"lambda:InvokedViaFunctionUrl": "true"}},
            ),
        ],
    )
    identity_role["AssumeRolePolicyDocument"] = policy(
        [
            {
                "Effect": "Allow",
                "Principal": {"Federated": "cognito-identity.amazonaws.com"},
                "Action": "sts:AssumeRoleWithWebIdentity",
                "Condition": {
                    "StringEquals": {"cognito-identity.amazonaws.com:aud": ref("Identities")},
                    "ForAnyValue:StringLike": {
                        "cognito-identity.amazonaws.com:amr": "authenticated"
                    },
                },
            }
        ]
    )
    resources["SignedInRole"] = resource(
        "AWS::IAM::Role",
        identity_role,
        "Browser credentials can invoke only this function, never access the database.",
        ["Scope identity-pool trust to this pool and authenticated identities."],
    )
    resources["IdentityRoles"] = resource(
        "AWS::Cognito::IdentityPoolRoleAttachment",
        {"IdentityPoolId": ref("Identities"), "Roles": {"authenticated": att("SignedInRole")}},
        "Attach the least-privilege browser role.",
    )
    resources["OriginAccess"] = resource(
        "AWS::CloudFront::OriginAccessControl",
        {
            "OriginAccessControlConfig": {
                "Name": sub("${AWS::StackName}-origin"),
                "OriginAccessControlOriginType": "lambda",
                "SigningBehavior": "always",
                "SigningProtocol": "sigv4",
            }
        },
        "CloudFront signs requests for the public static assets.",
    )
    resources["Website"] = resource(
        "AWS::CloudFront::Distribution",
        {
            "DistributionConfig": {
                "Enabled": True,
                "Comment": sub("${AWS::StackName} static website"),
                "HttpVersion": "http2and3",
                "IPV6Enabled": True,
                "Origins": [
                    {
                        "Id": "app",
                        "DomainName": {
                            "Fn::Select": [2, {"Fn::Split": ["/", att("AppUrl", "FunctionUrl")]}]
                        },
                        "OriginAccessControlId": ref("OriginAccess"),
                        "CustomOriginConfig": {
                            "OriginProtocolPolicy": "https-only",
                            "OriginSSLProtocols": ["TLSv1.2"],
                        },
                    }
                ],
                "DefaultCacheBehavior": {
                    "TargetOriginId": "app",
                    "ViewerProtocolPolicy": "redirect-to-https",
                    "AllowedMethods": ["GET", "HEAD", "OPTIONS"],
                    "CachedMethods": ["GET", "HEAD"],
                    "Compress": True,
                    "CachePolicyId": "658327ea-f89d-4fab-a63d-7e88639e58f6",
                },
                "ViewerCertificate": {"CloudFrontDefaultCertificate": True},
            }
        },
        "Cache only the static frontend using the standard monthly free allowance.",
        [
            "Use the default domain; no paid flat-rate subscription or Lambda@Edge.",
            "Authenticated API requests go directly to the signed Function URL.",
        ],
    )
    cf_source = sub("arn:${AWS::Partition}:cloudfront::${AWS::AccountId}:distribution/${Website}")
    for name, action in [
        ("CloudFrontUrlPermission", "lambda:InvokeFunctionUrl"),
        ("CloudFrontInvokePermission", "lambda:InvokeFunction"),
    ]:
        extra = (
            {"FunctionUrlAuthType": "AWS_IAM"}
            if action.endswith("Url")
            else {"InvokedViaFunctionUrl": True}
        )
        resources[name] = resource(
            "AWS::Lambda::Permission",
            {
                "FunctionName": ref("App"),
                "Action": action,
                "Principal": "cloudfront.amazonaws.com",
                "SourceArn": cf_source,
                "SourceAccount": ref("AWS::AccountId"),
                **extra,
            },
            "Only this distribution may fetch static assets.",
        )
    resources["GuardRole"] = resource(
        "AWS::IAM::Role",
        role(
            "lambda.amazonaws.com",
            [
                allow(
                    ["lambda:PutFunctionConcurrency", "lambda:GetFunctionConcurrency"], att("App")
                ),
                allow(["dynamodb:GetItem", "dynamodb:PutItem"], att("Tasks")),
                allow(["logs:CreateLogStream", "logs:PutLogEvents"], att("GuardLogs")),
                allow(
                    [
                        "cloudwatch:GetMetricStatistics",
                        "freetier:GetAccountPlanState",
                        "freetier:GetFreeTierUsage",
                    ],
                    "*",
                ),
            ],
        ),
        "Cost brake can only pause this app; read-only metrics and Free Tier APIs require wildcard resource scope.",
    )
    resources["Guard"] = resource(
        "AWS::Lambda::Function",
        {
            "FunctionName": sub("${AWS::StackName}-guard"),
            "Runtime": "python3.12",
            "Handler": "index.handler",
            "Architectures": ["arm64"],
            "Role": att("GuardRole"),
            "MemorySize": 128,
            "Timeout": 60,
            "Code": {"ZipFile": guard_code},
            "Environment": {
                "Variables": {
                    "APP_FUNCTION_NAME": ref("App"),
                    "TABLE_NAME": ref("Tasks"),
                    "MONTHLY_INVOCATION_LIMIT": "50000",
                    "ALLOW_PAID_PLAN": "false",
                }
            },
        },
        "Pause on traffic spikes, allowance usage, credits, expiry, or unverifiable safety state.",
        ["Never delete data or automatically resume traffic."],
        DependsOn=["GuardLogs"],
    )
    resources["GuardAsync"] = resource(
        "AWS::Lambda::EventInvokeConfig",
        {
            "FunctionName": ref("Guard"),
            "Qualifier": "$LATEST",
            "MaximumRetryAttempts": 0,
            "MaximumEventAgeInSeconds": 60,
        },
        "Avoid repeated monitor invocations; the next scheduled check retries independently.",
    )
    resources["GuardSchedule"] = resource(
        "AWS::Events::Rule",
        {
            "ScheduleExpression": "rate(1 hour)",
            "State": "ENABLED",
            "Targets": [
                {
                    "Arn": att("Guard"),
                    "Id": "cost-guard",
                    "RetryPolicy": {"MaximumRetryAttempts": 0, "MaximumEventAgeInSeconds": 60},
                }
            ],
        },
        "Hourly safety check independent from user traffic.",
    )
    resources["GuardSchedulePermission"] = resource(
        "AWS::Lambda::Permission",
        {
            "FunctionName": ref("Guard"),
            "Action": "lambda:InvokeFunction",
            "Principal": "events.amazonaws.com",
            "SourceArn": att("GuardSchedule"),
            "SourceAccount": ref("AWS::AccountId"),
        },
        "Only this scheduled rule can invoke the guard.",
    )
    resources["TrafficAlarm"] = resource(
        "AWS::CloudWatch::Alarm",
        {
            "AlarmName": sub("${AWS::StackName}-unexpected-traffic"),
            "AlarmDescription": "Pause the personal app after 200 Lambda invocations within 5 minutes.",
            "Namespace": "AWS/Lambda",
            "MetricName": "Invocations",
            "Dimensions": [{"Name": "FunctionName", "Value": ref("App")}],
            "Statistic": "Sum",
            "Period": 300,
            "EvaluationPeriods": 1,
            "Threshold": 200,
            "ComparisonOperator": "GreaterThanOrEqualToThreshold",
            "TreatMissingData": "notBreaching",
            "AlarmActions": [att("Guard")],
        },
        "Traffic spike protection using one standard-resolution alarm within the free allowance.",
    )
    resources["GuardAlarmPermission"] = resource(
        "AWS::Lambda::Permission",
        {
            "FunctionName": ref("Guard"),
            "Action": "lambda:InvokeFunction",
            "Principal": "lambda.alarms.cloudwatch.amazonaws.com",
            "SourceArn": att("TrafficAlarm"),
            "SourceAccount": ref("AWS::AccountId"),
        },
        "Only this alarm can trigger the brake.",
    )
    outputs = {
        "WebsiteUrl": sub("https://${Website.DomainName}"),
        "ApiUrl": att("AppUrl", "FunctionUrl"),
        "UserPoolId": ref("Users"),
        "ClientId": ref("WebClient"),
        "IdentityPoolId": ref("Identities"),
        "TableName": ref("Tasks"),
        "AppFunction": ref("App"),
        "GuardFunction": ref("Guard"),
        "DistributionId": ref("Website"),
    }
    return {
        "AWSTemplateFormatVersion": "2010-09-09",
        "Description": "Private personal todo application using monthly free allowances and an automatic cost brake.",
        "Metadata": {
            "AWSToolsMetrics": {"AWSAgentToolkit": "aws-cloudformation@3"},
            "com.aws.cloudformation.Context": {
                "ref": [{"at": "README.md", "has": "architecture, cost controls, recovery"}],
                "must": [
                    "Deploy regional resources only in ap-southeast-2.",
                    "Keep all AWS billing-plan changes manual.",
                ],
            },
        },
        "Parameters": {
            "WebOrigin": {
                "Type": "String",
                "Default": "https://example.invalid",
                "AllowedPattern": "https://[a-zA-Z0-9.-]+",
                "Description": "Exact CloudFront origin; filled after the first deployment to avoid a dependency cycle.",
            }
        },
        "Resources": resources,
        "Outputs": {name: {"Value": value, "Description": name} for name, value in outputs.items()},
    }
