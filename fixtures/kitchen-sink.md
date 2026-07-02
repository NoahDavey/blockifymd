# Deploy report :rocket:

**Status:** all green. Details below.

## Summary

| Service | Result |
| --- | :-: |
| api | ✅ |
| worker | ✅ |

### Steps

1. build
2. test
   - unit
   - integration
3. release

- [x] notify <#C012ABCDEF>
- [ ] update the runbook

> Rollback plan: `make rollback`

```bash
make deploy ENV=prod
```

---

![dashboard](https://example.com/dash.png)

Questions to @here or <@U012ABCDEF>.
